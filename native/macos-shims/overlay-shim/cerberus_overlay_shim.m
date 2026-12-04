// Cerberus macOS Overlay & Experimental CAMetalLayer Frame Generation Shim
// Injected via DYLD_INSERT_LIBRARIES when Frame Generation or Force V-Sync is enabled.
// Zero-overhead passthrough when CERBERUS_FG_MODE is unset or "off" and CERBERUS_FORCE_VSYNC is unset.

#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#import <objc/runtime.h>
#import <os/lock.h>
#import <stdlib.h>
#import <string.h>

static int g_fgMultiplier = 1;       // 1 = off, 2 = 2x, 3 = 3x
static int g_forceVsync = -1;        // -1 = untouched, 0 = off, 1 = on
static BOOL g_debugLog = NO;

static os_unfair_lock g_fgLock = OS_UNFAIR_LOCK_INIT;
static id<MTLTexture> g_prevTexture = nil;
static id<MTLComputePipelineState> g_blendPipeline = nil;
static id<MTLDevice> g_cachedDevice = nil;
static uint64_t g_frameCounter = 0;

static NSString *const kBlendKernelSource = @""
"#include <metal_stdlib>\n"
"using namespace metal;\n"
"kernel void cerberus_fg_blend(\n"
"    texture2d<half, access::read> prevTex [[texture(0)]],\n"
"    texture2d<half, access::read> currTex [[texture(1)]],\n"
"    texture2d<half, access::write> outTex [[texture(2)]],\n"
"    constant float &alpha [[buffer(0)]],\n"
"    uint2 gid [[thread_position_in_grid]]) {\n"
"  if (gid.x >= outTex.get_width() || gid.y >= outTex.get_height()) return;\n"
"  half4 p = prevTex.read(gid);\n"
"  half4 c = currTex.read(gid);\n"
"  outTex.write(mix(p, c, half(alpha)), gid);\n"
"}\n";

static void cerberus_log(NSString *fmt, ...) {
  if (!g_debugLog) return;
  va_list args;
  va_start(args, fmt);
  NSString *msg = [[NSString alloc] initWithFormat:fmt arguments:args];
  va_end(args);
  fprintf(stderr, "[CerberusMetalFG] %s\n", [msg UTF8String]);
}

static id<MTLComputePipelineState> cerberus_get_blend_pipeline(id<MTLDevice> device) {
  if (!device) return nil;
  if (g_blendPipeline && g_cachedDevice == device) return g_blendPipeline;

  NSError *err = nil;
  id<MTLLibrary> lib = [device newLibraryWithSource:kBlendKernelSource options:nil error:&err];
  if (!lib) {
    cerberus_log(@"Failed to compile FG kernel: %@", err);
    return nil;
  }
  id<MTLFunction> fn = [lib newFunctionWithName:@"cerberus_fg_blend"];
  if (!fn) return nil;

  id<MTLComputePipelineState> pso = [device newComputePipelineStateWithFunction:fn error:&err];
  if (!pso) {
    cerberus_log(@"Failed to create FG pipeline: %@", err);
    return nil;
  }
  g_cachedDevice = device;
  g_blendPipeline = pso;
  return pso;
}

static id<MTLTexture> cerberus_ensure_prev_texture(id<MTLDevice> device, id<MTLTexture> src) {
  if (g_prevTexture &&
      g_prevTexture.width == src.width &&
      g_prevTexture.height == src.height &&
      g_prevTexture.pixelFormat == src.pixelFormat) {
    return g_prevTexture;
  }
  MTLTextureDescriptor *desc =
      [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:src.pixelFormat
                                                         width:src.width
                                                        height:src.height
                                                     mipmapped:NO];
  desc.storageMode = MTLStorageModePrivate;
  desc.usage = MTLTextureUsageShaderRead | MTLTextureUsageShaderWrite;
  g_prevTexture = [device newTextureWithDescriptor:desc];
  return g_prevTexture;
}

// Swizzled CAMetalLayer.setDisplaySyncEnabled:
static void (*orig_setDisplaySyncEnabled)(id, SEL, BOOL) = NULL;
static void swizzled_setDisplaySyncEnabled(id self, SEL _cmd, BOOL enabled) {
  if (g_forceVsync == 1) {
    enabled = YES;
  } else if (g_forceVsync == 0) {
    enabled = NO;
  }
  if (orig_setDisplaySyncEnabled) {
    orig_setDisplaySyncEnabled(self, _cmd, enabled);
  }
}

// Swizzled CAMetalLayer.nextDrawable
static id<CAMetalDrawable> (*orig_nextDrawable)(id, SEL) = NULL;
static id<CAMetalDrawable> swizzled_nextDrawable(id self, SEL _cmd) {
  if (g_forceVsync == 1 && [self respondsToSelector:@selector(setDisplaySyncEnabled:)]) {
    if (orig_setDisplaySyncEnabled) {
      orig_setDisplaySyncEnabled(self, @selector(setDisplaySyncEnabled:), YES);
    }
  }
  return orig_nextDrawable ? orig_nextDrawable(self, _cmd) : nil;
}

// Swizzled MTLCommandBuffer.presentDrawable:
static void (*orig_presentDrawable)(id, SEL, id<MTLDrawable>) = NULL;
static void swizzled_presentDrawable(id self, SEL _cmd, id<MTLDrawable> drawable) {
  if (g_fgMultiplier <= 1 || ![drawable conformsToProtocol:@protocol(CAMetalDrawable)]) {
    if (orig_presentDrawable) orig_presentDrawable(self, _cmd, drawable);
    return;
  }

  id<CAMetalDrawable> metalDrawable = (id<CAMetalDrawable>)drawable;
  CAMetalLayer *layer = metalDrawable.layer;
  id<MTLTexture> currTex = metalDrawable.texture;
  id<MTLDevice> device = [self device];

  if (!layer || !currTex || !device || currTex.width < 64 || currTex.height < 64) {
    if (orig_presentDrawable) orig_presentDrawable(self, _cmd, drawable);
    return;
  }

  os_unfair_lock_lock(&g_fgLock);
  g_frameCounter++;
  BOOL hadPrev = (g_prevTexture != nil &&
                  g_prevTexture.width == currTex.width &&
                  g_prevTexture.height == currTex.height &&
                  g_prevTexture.pixelFormat == currTex.pixelFormat);

  id<MTLComputePipelineState> pso = hadPrev ? cerberus_get_blend_pipeline(device) : nil;

  // Synthesize intermediate frame(s) if layer has spare drawables and pipeline is ready
  if (hadPrev && pso && layer.framebufferOnly == NO) {
    int extraFrames = g_fgMultiplier - 1;
    for (int i = 1; i <= extraFrames; i++) {
      id<CAMetalDrawable> synthDrawable =
          orig_nextDrawable ? orig_nextDrawable(layer, @selector(nextDrawable)) : nil;
      if (!synthDrawable || !synthDrawable.texture) break;

      float alpha = (float)i / (float)g_fgMultiplier;
      id<MTLComputeCommandEncoder> enc = [self computeCommandEncoder];
      if (enc) {
        [enc setComputePipelineState:pso];
        [enc setTexture:g_prevTexture atIndex:0];
        [enc setTexture:currTex atIndex:1];
        [enc setTexture:synthDrawable.texture atIndex:2];
        [enc setBytes:&alpha length:sizeof(float) atIndex:0];
        MTLSize tg = MTLSizeMake(16, 16, 1);
        MTLSize grid = MTLSizeMake(currTex.width, currTex.height, 1);
        [enc dispatchThreads:grid threadsPerThreadgroup:tg];
        [enc endEncoding];
        if (orig_presentDrawable) {
          orig_presentDrawable(self, _cmd, synthDrawable);
        }
      }
    }
  }

  // Copy current frame into g_prevTexture for next cycle
  id<MTLTexture> prevTex = cerberus_ensure_prev_texture(device, currTex);
  if (prevTex) {
    id<MTLBlitCommandEncoder> blit = [self blitCommandEncoder];
    if (blit) {
      [blit copyFromTexture:currTex
                sourceSlice:0
                sourceLevel:0
               sourceOrigin:MTLOriginMake(0, 0, 0)
                 sourceSize:MTLSizeMake(currTex.width, currTex.height, 1)
                  toTexture:prevTex
           destinationSlice:0
           destinationLevel:0
          destinationOrigin:MTLOriginMake(0, 0, 0)];
      [blit endEncoding];
    }
  }
  os_unfair_lock_unlock(&g_fgLock);

  if (orig_presentDrawable) {
    orig_presentDrawable(self, _cmd, drawable);
  }
}

static void cerberus_swizzle_class(Class cls, SEL sel, IMP newImp, IMP *outOrig) {
  if (!cls) return;
  Method m = class_getInstanceMethod(cls, sel);
  if (!m) return;
  *outOrig = method_getImplementation(m);
  method_setImplementation(m, newImp);
}

__attribute__((constructor))
static void cerberus_overlay_shim_init(void) {
  const char *fgEnv = getenv("CERBERUS_FG_MODE");
  const char *npFgEnv = getenv("NP_FRAMEGEN");
  const char *vsyncEnv = getenv("CERBERUS_FORCE_VSYNC");
  const char *debugEnv = getenv("CERBERUS_FG_DEBUG");

  if (debugEnv && strcmp(debugEnv, "1") == 0) {
    g_debugLog = YES;
  }

  if (fgEnv) {
    if (strcmp(fgEnv, "3x") == 0 || strcmp(fgEnv, "3") == 0) {
      g_fgMultiplier = 3;
    } else if (strcmp(fgEnv, "2x") == 0 || strcmp(fgEnv, "2") == 0) {
      g_fgMultiplier = 2;
    }
  } else if (npFgEnv && strcmp(npFgEnv, "1") == 0) {
    g_fgMultiplier = 2;
  }

  if (vsyncEnv) {
    if (strcmp(vsyncEnv, "1") == 0) g_forceVsync = 1;
    else if (strcmp(vsyncEnv, "0") == 0) g_forceVsync = 0;
  }

  if (g_fgMultiplier <= 1 && g_forceVsync == -1) {
    return;
  }

  cerberus_log(@"Initialized (fg=%dx, forceVsync=%d)", g_fgMultiplier, g_forceVsync);

  Class metalLayerCls = objc_getClass("CAMetalLayer");
  if (metalLayerCls) {
    cerberus_swizzle_class(metalLayerCls,
                           @selector(setDisplaySyncEnabled:),
                           (IMP)swizzled_setDisplaySyncEnabled,
                           (IMP *)&orig_setDisplaySyncEnabled);
    cerberus_swizzle_class(metalLayerCls,
                           @selector(nextDrawable),
                           (IMP)swizzled_nextDrawable,
                           (IMP *)&orig_nextDrawable);
  }

  if (g_fgMultiplier > 1) {
    // Swizzle concrete Apple Silicon / Metal command buffer class dynamically
    id<MTLDevice> dev = MTLCreateSystemDefaultDevice();
    id<MTLCommandQueue> q = [dev newCommandQueue];
    id<MTLCommandBuffer> cb = [q commandBuffer];
    if (cb) {
      cerberus_swizzle_class([cb class],
                             @selector(presentDrawable:),
                             (IMP)swizzled_presentDrawable,
                             (IMP *)&orig_presentDrawable);
    }
  }
}
