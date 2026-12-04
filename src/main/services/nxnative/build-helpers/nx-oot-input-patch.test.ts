import assert from "node:assert/strict";
import test from "node:test";
import { applyOotFrontMacPatch } from "./nx-oot-input-patch.ts";

const SAMPLE_BOWSHOT_FRONT_MAC = `
static void cursor_hide_for_input(void) {
    if (!g_win.isKeyWindow || !NSApp.isActive) return;
}
static void push(void) {
    dm_input_set(g_btn, 0, 0, 0, 0);
}
static int key_bit(unsigned short code) {
    return -1;
}
static void on_key(NSEvent *e, int down) {
    if (!g_input_on) return;
    unsigned short c = e.keyCode;
    switch (c) { case 13: g_w = down; break; case 0: g_a = down; break; case 1: g_s = down; break; case 2: g_d = down; break; }
    if (down && (m || c == 13 || c == 0 || c == 1 || c == 2)) cursor_hide_for_input();
    push();
}
static void input_release(void) {
    if (g_mouse_down) { g_mouse_down = 0; dm_touch_set(NULL, 0); }
    pads_release();
}
- (void)mouseDown:(NSEvent *)e { [self mouseDragged:e]; }
- (void)mouseDragged:(NSEvent *)e { (void)e; }
- (void)mouseUp:(NSEvent *)e { (void)e; if (g_mouse_down) { g_mouse_down = 0; dm_touch_set(NULL, 0); } }
        g_win = win;
`;

test("applyOotFrontMacPatch injects DM_INPUT_MAPPING, mouse modes, and mouse buttons idempotently", () => {
  const first = applyOotFrontMacPatch(SAMPLE_BOWSHOT_FRONT_MAC);
  assert.equal(first.patched, true);
  assert.match(first.content, /DM_INPUT_MAPPING/);
  assert.match(first.content, /DM_MOUSE_BTN_LEFT/);
  assert.match(first.content, /DM_MOUSE_BTN_MIDDLE/);
  assert.match(first.content, /DM_MOUSE_BTN_RIGHT/);
  assert.match(first.content, /DM_SWITCH2_MOUSE/);
  assert.match(first.content, /DM_MOUSE_RIGHT_STICK/);
  assert.match(first.content, /win\.acceptsMouseMovedEvents = YES;/);
  assert.match(first.content, /if \(g_cursor_locked\) set_cursor_locked\(0\);/);

  const second = applyOotFrontMacPatch(first.content);
  assert.equal(second.patched, false);
  assert.equal(second.alreadyPatched, true);
  assert.equal(second.content, first.content);
});
