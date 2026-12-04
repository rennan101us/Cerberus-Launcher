import fs from "node:fs";
import path from "node:path";

const PATCH_MARKER = "/* CERBERUS_OOT_INPUT_MOUSE_PATCH */";

const CORE_HELPERS_BLOCK = `${PATCH_MARKER}
#define DM_KEY_MAP_MAX 256
static int g_key_map[DM_KEY_MAP_MAX];
static unsigned short g_mov_up = 13, g_mov_left = 0, g_mov_down = 1, g_mov_right = 2;
static float g_deadzone = 0.1f;
static int g_cursor_locked = 0;
static int g_display_cursor_hidden = 0;
static int32_t g_mouse_rx = 0, g_mouse_ry = 0;
static double g_mouse_last_move_s = 0.0;
static dispatch_source_t g_mouse_ticker = NULL;

static void push(void);

static void cursor_hide_for_input(void) {
    if (g_cursor_locked) return;
    if (!g_win.isKeyWindow || !NSApp.isActive) return;
    NSView *v = g_win.contentView;
    if (NSPointInRect([v convertPoint:g_win.mouseLocationOutsideOfEventStream fromView:nil], v.bounds)) [NSCursor setHiddenUntilMouseMoves:YES];
}

static int front_mouse_mode(void) {
    static int m = -1;
    if (m < 0) {
        const char *sw2 = getenv("DM_SWITCH2_MOUSE");
        const char *rstick = getenv("DM_MOUSE_RIGHT_STICK");
        if (sw2 && atoi(sw2)) m = 2;
        else if (rstick && atoi(rstick)) m = 1;
        else m = 0;
    }
    if (m != 1 && dm_joy_mouse_wanted()) return 2;
    return m;
}

static void set_cursor_locked(int locked) {
    if (g_cursor_locked == locked) return;
    g_cursor_locked = locked;
    if (locked) {
        if (g_win) {
            NSRect frame = g_win.frame;
            NSScreen *primaryScreen = NSScreen.screens.firstObject;
            CGFloat primaryH = primaryScreen ? primaryScreen.frame.size.height : 1080.0;
            CGPoint center = CGPointMake(NSMidX(frame), primaryH - NSMidY(frame));
            CGWarpMouseCursorPosition(center);
        }
        CGAssociateMouseAndMouseCursorPosition(false);
        if (!g_display_cursor_hidden) { CGDisplayHideCursor(kCGNullDirectDisplay); g_display_cursor_hidden = 1; }
        [NSCursor hide];
    } else {
        CGAssociateMouseAndMouseCursorPosition(true);
        if (g_display_cursor_hidden) { CGDisplayShowCursor(kCGNullDirectDisplay); g_display_cursor_hidden = 0; }
        [NSCursor unhide];
        g_mouse_rx = 0; g_mouse_ry = 0;
        push();
    }
}

static int sw2_side(void) {
    static int sd = -1;
    if (sd < 0) { const char *s = getenv("DM_SWITCH2_SIDE"); sd = (s && strcmp(s, "left") == 0) ? 0 : 1; }
    return sd;
}

static int sw2_lock_pref(void) {
    static int lp = -1;
    if (lp < 0) { const char *l = getenv("DM_SWITCH2_LOCK_CURSOR"); lp = (l && strcmp(l, "0") == 0) ? 0 : 1; }
    return lp;
}

static int should_lock_mouse(void) {
    int m = front_mouse_mode();
    if (m == 1) { const char *dm = getenv("DM_MOUSE_MODE"); return (dm && strcmp(dm, "rightDrag") == 0) ? 0 : 1; }
    if (m == 2) return sw2_lock_pref();
    return 0;
}

static uint64_t parse_btn_name(const char *name) {
    if (!name || !*name) return 0;
    if (strcasecmp(name, "A") == 0) return DM_BTN_A;
    if (strcasecmp(name, "B") == 0) return DM_BTN_B;
    if (strcasecmp(name, "X") == 0) return DM_BTN_X;
    if (strcasecmp(name, "Y") == 0) return DM_BTN_Y;
    if (strcasecmp(name, "L") == 0) return DM_BTN_L;
    if (strcasecmp(name, "R") == 0) return DM_BTN_R;
    if (strcasecmp(name, "ZL") == 0) return DM_BTN_ZL;
    if (strcasecmp(name, "ZR") == 0) return DM_BTN_ZR;
    if (strcasecmp(name, "+") == 0 || strcasecmp(name, "plus") == 0) return DM_BTN_PLUS;
    if (strcasecmp(name, "-") == 0 || strcasecmp(name, "minus") == 0 || strcmp(name, "−") == 0) return DM_BTN_MINUS;
    if (strcasecmp(name, "L3") == 0 || strcasecmp(name, "LS") == 0) return DM_BTN_LS;
    if (strcasecmp(name, "R3") == 0 || strcasecmp(name, "RS") == 0) return DM_BTN_RS;
    if (strcasecmp(name, "UP") == 0 || strcasecmp(name, "D-Pad Up") == 0) return DM_BTN_UP;
    if (strcasecmp(name, "DOWN") == 0 || strcasecmp(name, "D-Pad Down") == 0) return DM_BTN_DOWN;
    if (strcasecmp(name, "LEFT") == 0 || strcasecmp(name, "D-Pad Left") == 0) return DM_BTN_LEFT;
    if (strcasecmp(name, "RIGHT") == 0 || strcasecmp(name, "D-Pad Right") == 0) return DM_BTN_RIGHT;
    return 0;
}

static uint64_t mouse_left_fullkey_btn(int mode) {
    static uint64_t btn = 0; static int cached = 0;
    if (!cached) {
        const char *custom = getenv("DM_MOUSE_BTN_LEFT");
        if (custom && *custom) btn = parse_btn_name(custom);
        if (!btn) {
            if (mode == 2) { const char *s = getenv("DM_SWITCH2_SWAP_BTNS"); btn = (s && atoi(s)) ? DM_BTN_ZL : DM_BTN_ZR; }
            else btn = DM_BTN_ZR;
        }
        cached = 1;
    }
    return btn;
}

static uint64_t mouse_right_fullkey_btn(int mode) {
    static uint64_t btn = 0; static int cached = 0;
    if (!cached) {
        const char *custom = getenv("DM_MOUSE_BTN_RIGHT");
        if (custom && *custom) btn = parse_btn_name(custom);
        if (!btn) {
            if (mode == 2) { const char *s = getenv("DM_SWITCH2_SWAP_BTNS"); btn = (s && atoi(s)) ? DM_BTN_ZR : DM_BTN_ZL; }
            else btn = DM_BTN_ZL;
        }
        cached = 1;
    }
    return btn;
}

static uint64_t sw2_primary_joy_btn(void) {
    static int swap = -1;
    if (swap < 0) { const char *s = getenv("DM_SWITCH2_SWAP_BTNS"); swap = (s && atoi(s)) ? 1 : 0; }
    int sd = sw2_side();
    uint64_t base = (sd == 1) ? (swap ? DM_BTN_ZR : DM_BTN_R) : (swap ? DM_BTN_ZL : DM_BTN_L);
    return base | mouse_left_fullkey_btn(2);
}

static uint64_t sw2_secondary_joy_btn(void) {
    static int swap = -1;
    if (swap < 0) { const char *s = getenv("DM_SWITCH2_SWAP_BTNS"); swap = (s && atoi(s)) ? 1 : 0; }
    int sd = sw2_side();
    uint64_t base = (sd == 1) ? (swap ? DM_BTN_R : DM_BTN_ZR) : (swap ? DM_BTN_L : DM_BTN_ZL);
    return base | mouse_right_fullkey_btn(2);
}

static void front_handle_sw2_mouse_delta(float dx, float dy) {
    if (!g_input_on) return;
    static float sp = -1.0f; static int inv_y = -1;
    if (sp < 0.0f) {
        const char *s = getenv("DM_SWITCH2_MOUSE_SPEED");
        sp = s ? (float)atof(s) : 1.0f;
        if (sp <= 0.05f) sp = 1.0f;
        const char *iy = getenv("DM_SWITCH2_INVERT_Y");
        inv_y = (iy && atoi(iy)) ? 1 : 0;
    }
    float eff_dy = inv_y ? -dy : dy;
    dm_joy_mouse(0, sw2_side(), (int32_t)lrintf(dx * sp * 4.0f), (int32_t)lrintf(eff_dy * sp * 4.0f), DM_JOYMOUSE_CONNECTED | DM_JOYMOUSE_ON_SURFACE);
}

static void mouse_start_ticker(void) {
    if (g_mouse_ticker) return;
    g_mouse_ticker = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
    dispatch_source_set_timer(g_mouse_ticker, DISPATCH_TIME_NOW, 8333333ull, 1000000ull);
    dispatch_source_set_event_handler(g_mouse_ticker, ^{
        if (CACurrentMediaTime() - g_mouse_last_move_s > 0.018 && (g_mouse_rx != 0 || g_mouse_ry != 0)) {
            g_mouse_rx = 0; g_mouse_ry = 0; push();
        }
    });
    dispatch_resume(g_mouse_ticker);
}

static void front_handle_rstick_mouse_delta(float dx, float dy) {
    if (!g_input_on) return;
    if (fabsf(dx) < 0.01f && fabsf(dy) < 0.01f) return;
    mouse_start_ticker();
    static int inv_x = -1, inv_y = -1; static float sens = -1.0f;
    if (sens < 0.0f) {
        const char *ix = getenv("DM_MOUSE_INVERT_X");
        const char *iy = getenv("DM_MOUSE_INVERT_Y");
        const char *ms = getenv("DM_MOUSE_SENSITIVITY");
        inv_x = ix ? atoi(ix) : 0; inv_y = iy ? atoi(iy) : 0;
        sens = ms ? (float)atof(ms) : 5.0f;
        if (sens <= 0.05f) sens = 5.0f;
    }
    float eff_dx = inv_x ? -dx : dx;
    float eff_dy = inv_y ? dy : -dy;
    float speed = sqrtf(eff_dx * eff_dx + eff_dy * eff_dy);
    if (speed < 0.01f) return;
    float deflection = 3600.0f + speed * (sens * 140.0f);
    if (deflection > 32767.0f) deflection = 32767.0f;
    g_mouse_rx = (int32_t)lrintf((eff_dx / speed) * deflection);
    g_mouse_ry = (int32_t)lrintf((eff_dy / speed) * deflection);
    g_mouse_last_move_s = CACurrentMediaTime();
    push();
}

static void load_custom_input_mapping(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        for (int i = 0; i < DM_KEY_MAP_MAX; i++) g_key_map[i] = -1;
        g_key_map[38] = 0; g_key_map[40] = 1; g_key_map[32] = 2; g_key_map[34] = 3;
        g_key_map[3] = 4; g_key_map[5] = 5;
        g_key_map[12] = 6; g_key_map[14] = 7; g_key_map[6] = 8; g_key_map[8] = 9;
        g_key_map[36] = 10; g_key_map[48] = 11;
        g_key_map[123] = 12; g_key_map[126] = 13; g_key_map[124] = 14; g_key_map[125] = 15;
        const char *env_map = getenv("DM_INPUT_MAPPING");
        NSString *envPath = (env_map && *env_map) ? [NSString stringWithUTF8String:env_map] : nil;
        NSString *bundlePath = [[NSBundle mainBundle] pathForResource:@"input_mapping" ofType:@"json" inDirectory:@"dm"];
        NSString *appSupPath = [@"~/Library/Application Support/nxnative/input_mapping.json" stringByExpandingTildeInPath];
        NSFileManager *fm = [NSFileManager defaultManager];
        NSString *targetPath = (envPath && [fm fileExistsAtPath:envPath]) ? envPath : (bundlePath && [fm fileExistsAtPath:bundlePath]) ? bundlePath : (appSupPath && [fm fileExistsAtPath:appSupPath]) ? appSupPath : nil;
        if (!targetPath) return;
        NSData *data = [NSData dataWithContentsOfFile:targetPath];
        if (!data) return;
        NSDictionary *dict = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        if (![dict isKindOfClass:[NSDictionary class]]) return;
        if ([dict[@"analogDeadzone"] respondsToSelector:@selector(floatValue)]) {
            float dz = [dict[@"analogDeadzone"] floatValue];
            if (dz >= 0.0f && dz < 0.95f) g_deadzone = dz;
        }
        NSDictionary *mov = dict[@"keyboardMovement"];
        if ([mov isKindOfClass:[NSDictionary class]]) {
            if (mov[@"up"]) g_mov_up = [mov[@"up"] unsignedShortValue];
            if (mov[@"left"]) g_mov_left = [mov[@"left"] unsignedShortValue];
            if (mov[@"down"]) g_mov_down = [mov[@"down"] unsignedShortValue];
            if (mov[@"right"]) g_mov_right = [mov[@"right"] unsignedShortValue];
        }
        NSDictionary *kb = dict[@"keyboard"];
        if ([kb isKindOfClass:[NSDictionary class]] && kb.count > 0) {
            for (int i = 0; i < DM_KEY_MAP_MAX; i++) g_key_map[i] = -1;
            for (NSString *keyStr in kb) {
                int code = [keyStr intValue];
                id val = kb[keyStr];
                if (code >= 0 && code < DM_KEY_MAP_MAX && [val isKindOfClass:[NSString class]]) {
                    uint64_t btn = parse_btn_name([(NSString *)val UTF8String]);
                    if (btn) { for (int b = 0; b < 16; b++) { if (btn == (1ull << b)) { g_key_map[code] = b; break; } } }
                }
            }
        }
        LOG("front end: loaded input mapping from %s (profile: %s, deadzone %.2f)", targetPath.UTF8String, [dict[@"name"] isKindOfClass:[NSString class]] ? [dict[@"name"] UTF8String] : "default", g_deadzone);
    });
}

static void push(void) {
    int32_t lx = (g_d - g_a) * 32767, ly = (g_w - g_s) * 32767;
    int32_t rx = (g_rr - g_rl) * 32767, ry = (g_ru - g_rd) * 32767;
    if (g_mouse_rx != 0 || g_mouse_ry != 0) { rx = g_mouse_rx; ry = g_mouse_ry; }
    dm_input_set(g_btn, lx, ly, rx, ry);
}

static int key_bit(unsigned short code) {
    load_custom_input_mapping();
    return code < DM_KEY_MAP_MAX ? g_key_map[code] : -1;
}`;

const MOUSE_HANDLERS_BLOCK = `- (void)mouseDown:(NSEvent *)e {
    if (!g_input_on) return;
    int mode = front_mouse_mode();
    if (mode == 2) {
        if (!g_cursor_locked && sw2_lock_pref()) set_cursor_locked(1);
        g_btn |= mouse_left_fullkey_btn(2); push();
        dm_joy_set(0, sw2_side(), sw2_primary_joy_btn(), 0, 0);
        return;
    } else if (mode == 1) {
        if (!g_cursor_locked && should_lock_mouse()) set_cursor_locked(1);
        g_btn |= mouse_left_fullkey_btn(1); push();
        return;
    }
    const char *customLeft = getenv("DM_MOUSE_BTN_LEFT");
    if (customLeft && *customLeft) { uint64_t b = parse_btn_name(customLeft); if (b) { g_btn |= b; push(); return; } }
    [self mouseDragged:e];
}
- (void)mouseDragged:(NSEvent *)e {
    if (!g_input_on) return;
    int mode = front_mouse_mode();
    if (mode == 2) { front_handle_sw2_mouse_delta((float)e.deltaX, (float)e.deltaY); front_handle_rstick_mouse_delta((float)e.deltaX, (float)e.deltaY); return; }
    if (mode == 1) { front_handle_rstick_mouse_delta((float)e.deltaX, (float)e.deltaY); return; }
    NSPoint p = [self convertPoint:e.locationInWindow fromView:nil]; NSSize b = self.bounds.size;
    double w = b.width, h = b.height; if (w <= 0 || h <= 0) return;
    static int fill = -1; if (fill < 0) { const char *ef = getenv("DM_PICTURE_FIT"); fill = ef && !strcmp(ef, "fill"); }
    double a = g_picture_aspect; if ((w / h > a) == !fill) w = h * a; else h = w / a;
    double x0 = (b.width - w) / 2, y0 = (b.height - h) / 2;
    dm_touch t = {0, (float)fmin(fmax((p.x - x0) / w, 0), 0.999), (float)fmin(fmax(1 - (p.y - y0) / h, 0), 0.999)};
    dm_touch_set(&t, 1); g_mouse_down = 1;
}
- (void)mouseUp:(NSEvent *)e {
    int mode = front_mouse_mode();
    if (mode == 2) { g_btn &= ~mouse_left_fullkey_btn(2); push(); dm_joy_set(0, sw2_side(), 0, 0, 0); return; }
    if (mode == 1) { g_btn &= ~mouse_left_fullkey_btn(1); push(); return; }
    const char *customLeft = getenv("DM_MOUSE_BTN_LEFT");
    if (customLeft && *customLeft) { uint64_t b = parse_btn_name(customLeft); if (b) { g_btn &= ~b; push(); return; } }
    (void)e; if (g_mouse_down) { g_mouse_down = 0; dm_touch_set(NULL, 0); }
}
- (void)rightMouseDown:(NSEvent *)e {
    if (!g_input_on) return;
    int mode = front_mouse_mode();
    if (mode == 2) {
        if (!g_cursor_locked && sw2_lock_pref()) set_cursor_locked(1);
        g_btn |= mouse_right_fullkey_btn(2); push();
        dm_joy_set(0, sw2_side(), sw2_secondary_joy_btn(), 0, 0);
        return;
    } else if (mode == 1) {
        const char *dm = getenv("DM_MOUSE_MODE");
        if (dm && strcmp(dm, "rightDrag") == 0) set_cursor_locked(1);
        else { if (!g_cursor_locked && should_lock_mouse()) set_cursor_locked(1); g_btn |= mouse_right_fullkey_btn(1); push(); }
        return;
    }
    const char *customRight = getenv("DM_MOUSE_BTN_RIGHT");
    if (customRight && *customRight) { uint64_t b = parse_btn_name(customRight); if (b) { g_btn |= b; push(); return; } }
    (void)e;
}
- (void)rightMouseUp:(NSEvent *)e {
    int mode = front_mouse_mode();
    if (mode == 2) { g_btn &= ~mouse_right_fullkey_btn(2); push(); dm_joy_set(0, sw2_side(), 0, 0, 0); return; }
    if (mode == 1) {
        const char *dm = getenv("DM_MOUSE_MODE");
        if (dm && strcmp(dm, "rightDrag") == 0) set_cursor_locked(0);
        else { g_btn &= ~mouse_right_fullkey_btn(1); push(); }
        return;
    }
    const char *customRight = getenv("DM_MOUSE_BTN_RIGHT");
    if (customRight && *customRight) { uint64_t b = parse_btn_name(customRight); if (b) { g_btn &= ~b; push(); return; } }
    (void)e;
}
- (void)otherMouseDown:(NSEvent *)e {
    if (e.buttonNumber == 2) {
        const char *custom = getenv("DM_MOUSE_BTN_MIDDLE");
        if (custom && *custom) { uint64_t b = parse_btn_name(custom); if (b) { g_btn |= b; push(); return; } }
    }
    [super otherMouseDown:e];
}
- (void)otherMouseUp:(NSEvent *)e {
    if (e.buttonNumber == 2) {
        const char *custom = getenv("DM_MOUSE_BTN_MIDDLE");
        if (custom && *custom) { uint64_t b = parse_btn_name(custom); if (b) { g_btn &= ~b; push(); return; } }
    }
    [super otherMouseUp:e];
}
- (void)mouseMoved:(NSEvent *)e {
    int mode = front_mouse_mode();
    if (g_cursor_locked || (mode == 2 && !sw2_lock_pref())) {
        if (mode == 2) { front_handle_sw2_mouse_delta((float)e.deltaX, (float)e.deltaY); front_handle_rstick_mouse_delta((float)e.deltaX, (float)e.deltaY); }
        else if (mode == 1 && g_cursor_locked) front_handle_rstick_mouse_delta((float)e.deltaX, (float)e.deltaY);
    }
}
- (void)rightMouseDragged:(NSEvent *)e {
    if (!g_input_on) return;
    int mode = front_mouse_mode();
    if (mode == 2) { front_handle_sw2_mouse_delta((float)e.deltaX, (float)e.deltaY); front_handle_rstick_mouse_delta((float)e.deltaX, (float)e.deltaY); }
    else if (mode == 1) front_handle_rstick_mouse_delta((float)e.deltaX, (float)e.deltaY);
}`;

export function applyOotFrontMacPatch(source: string): {
  patched: boolean;
  alreadyPatched?: boolean;
  content: string;
} {
  if (
    source.includes(PATCH_MARKER) ||
    (source.includes("DM_INPUT_MAPPING") &&
      source.includes("DM_MOUSE_BTN_LEFT"))
  ) {
    return { patched: false, alreadyPatched: true, content: source };
  }

  let next = source;

  const coreRe =
    /static void cursor_hide_for_input\(void\) \{[\s\S]*?static int key_bit\(unsigned short code\) \{[\s\S]*?\n\}/;
  if (!coreRe.test(next)) {
    return { patched: false, content: source };
  }
  next = next.replace(coreRe, CORE_HELPERS_BLOCK);

  next = next.replace(
    `static void on_key(NSEvent *e, int down) {\n    if (!g_input_on) return;\n    unsigned short c = e.keyCode;`,
    `static void on_key(NSEvent *e, int down) {\n    if (!g_input_on) return;\n    load_custom_input_mapping();\n    unsigned short c = e.keyCode;\n    if (c == 53 && down && g_cursor_locked) { set_cursor_locked(0); return; }`
  );

  next = next.replace(
    `switch (c) { case 13: g_w = down; break; case 0: g_a = down; break; case 1: g_s = down; break; case 2: g_d = down; break; }`,
    `int is_mov = 0;\n    if (c == g_mov_up) { g_w = down; is_mov = 1; }\n    else if (c == g_mov_left) { g_a = down; is_mov = 1; }\n    else if (c == g_mov_down) { g_s = down; is_mov = 1; }\n    else if (c == g_mov_right) { g_d = down; is_mov = 1; }`
  );

  next = next.replace(
    `if (down && (m || c == 13 || c == 0 || c == 1 || c == 2)) cursor_hide_for_input();`,
    `if (down && (m || is_mov)) cursor_hide_for_input();`
  );

  next = next.replace(
    `if (g_mouse_down) { g_mouse_down = 0; dm_touch_set(NULL, 0); }\n    pads_release();`,
    `if (g_cursor_locked) set_cursor_locked(0);\n    if (g_mouse_down) { g_mouse_down = 0; dm_touch_set(NULL, 0); }\n    pads_release();`
  );

  const mouseRe =
    /- \(void\)mouseDown:\(NSEvent \*\)e \{[\s\S]*?- \(void\)mouseUp:\(NSEvent \*\)e \{[^\n]*\}/;
  if (!mouseRe.test(next)) {
    return { patched: false, content: source };
  }
  next = next.replace(mouseRe, MOUSE_HANDLERS_BLOCK);

  next = next.replace(
    `        g_win = win;\n`,
    `        g_win = win;\n        win.acceptsMouseMovedEvents = YES;\n        load_custom_input_mapping();\n`
  );

  return { patched: true, content: next };
}

export function patchOotFrontMacInput(engineDir: string): {
  ok: boolean;
  patched: boolean;
  alreadyPatched?: boolean;
} {
  const frontMacPath = path.join(engineDir, "dm", "host", "front_mac.m");
  if (!fs.existsSync(frontMacPath)) {
    return { ok: false, patched: false };
  }
  const source = fs.readFileSync(frontMacPath, "utf8");
  const result = applyOotFrontMacPatch(source);
  if (result.alreadyPatched) {
    return { ok: true, patched: false, alreadyPatched: true };
  }
  if (!result.patched) {
    return { ok: false, patched: false };
  }
  fs.writeFileSync(frontMacPath, result.content, "utf8");
  return { ok: true, patched: true };
}
