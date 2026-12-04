import AppKit
import GameController

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
GCController.shouldMonitorBackgroundEvents = true

struct Buttons {
    var chord = false
    var pressed = Set<String>()
}
var previous: [ObjectIdentifier: Buttons] = [:]

func emit(_ line: String) {
    print(line)
    fflush(stdout)
}

Timer.scheduledTimer(withTimeInterval: 1.0 / 30.0, repeats: true) { _ in
    let foreground = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
    var current: [ObjectIdentifier: Buttons] = [:]
    for controller in GCController.controllers() {
        guard let pad = controller.extendedGamepad else { continue }
        let id = ObjectIdentifier(controller)
        let last = previous[id] ?? Buttons()
        let select = pad.buttonOptions?.isPressed ?? false
        let menu = pad.buttonMenu.isPressed
        var state = Buttons(chord: last.chord)
        if !select && !menu { state.chord = false }
        if select && menu && !state.chord {
            state.chord = true
            emit("chord \(foreground)")
        }
        let keys = [
            ("Left", pad.dpad.left.isPressed || pad.leftThumbstick.xAxis.value < -0.65),
            ("Right", pad.dpad.right.isPressed || pad.leftThumbstick.xAxis.value > 0.65),
            ("Up", pad.dpad.up.isPressed || pad.leftThumbstick.yAxis.value > 0.65),
            ("Down", pad.dpad.down.isPressed || pad.leftThumbstick.yAxis.value < -0.65),
            ("Return", pad.buttonA.isPressed),
            ("Escape", pad.buttonB.isPressed)
        ]
        for (key, pressed) in keys where pressed {
            state.pressed.insert(key)
            if !select && !menu && !last.pressed.contains(key) {
                emit("key \(foreground) \(key)")
            }
        }
        current[id] = state
    }
    previous = current
}

DispatchQueue.global().async {
    while let line = readLine() {
        let fields = line.split(separator: " ")
        guard let last = fields.last, let pid = Int32(last), pid > 0 else { continue }
        let action = fields.count == 3 ? String(fields[0]) : nil
        let sequence = fields.count == 3 ? Int(fields[1]) : nil
        DispatchQueue.main.async {
            let game = NSRunningApplication(processIdentifier: pid)
            switch action {
            case "hide":
                emit("game-action \(sequence ?? 0) \(game?.hide() == true ? "ok" : "error")")
            case "resume":
                game?.unhide()
                emit("game-action \(sequence ?? 0) \(game?.activate(options: []) == true ? "ok" : "error")")
            default:
                game?.activate(options: [])
            }
        }
    }
    DispatchQueue.main.async { app.terminate(nil) }
}
app.run()
