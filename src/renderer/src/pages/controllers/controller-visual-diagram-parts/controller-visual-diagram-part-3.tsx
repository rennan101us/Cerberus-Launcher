import cn from "classnames";
import type { ControllerModelId } from "./controller-visual-diagram-part-1";

export function renderControllerBodySvg(modelId: ControllerModelId) {
  if (modelId === "steam_new") {
    return (
      <g className="controller-diagram__shell">
        {/* Triggers & Bumpers */}
        <path
          d="M276,102 C284,76 318,70 360,78 L364,96 L276,108 Z"
          className="controller-diagram__trigger"
        />
        <path
          d="M604,102 C596,76 562,70 520,78 L516,96 L604,108 Z"
          className="controller-diagram__trigger"
        />
        <path
          d="M268,120 C278,98 322,94 370,100 L370,116 L268,126 Z"
          className="controller-diagram__bumper"
        />
        <path
          d="M612,120 C602,98 558,94 510,100 L510,116 L612,126 Z"
          className="controller-diagram__bumper"
        />
        {/* Wide angular grip Steam Controller body */}
        <path
          d="M272,118 C246,128 228,174 224,242 C220,314 246,366 282,368 C308,370 328,330 356,312 C382,292 406,292 440,292 C474,292 498,292 524,312 C552,330 572,370 598,368 C634,366 660,314 656,242 C652,174 634,128 608,118 C580,108 530,104 440,104 C350,104 300,108 272,118 Z"
          className="controller-diagram__chassis"
        />
        {/* Dual Rounded-Square Trackpads */}
        <rect
          x="320"
          y="236"
          width="56"
          height="56"
          rx="10"
          className="controller-diagram__trackpad"
        />
        <rect
          x="504"
          y="236"
          width="56"
          height="56"
          rx="10"
          className="controller-diagram__trackpad"
        />
        <path
          d="M348,244 L348,284 M328,264 L368,264 M532,244 L532,284 M512,264 L552,264"
          className="controller-diagram__trackpad-cross"
        />
        <circle
          cx="440"
          cy="196"
          r="14"
          className="controller-diagram__guide"
        />
        <text
          x="440"
          y="200"
          textAnchor="middle"
          className="controller-diagram__guide-label"
        >
          S
        </text>
      </g>
    );
  }

  if (modelId === "dualsense" || modelId === "dualshock4") {
    const isDualSense = modelId === "dualsense";
    return (
      <g className="controller-diagram__shell">
        <path
          d="M294,104 C300,76 326,72 362,80 L364,96 L292,110 Z"
          className="controller-diagram__trigger"
        />
        <path
          d="M586,104 C580,76 554,72 518,80 L516,96 L588,110 Z"
          className="controller-diagram__trigger"
        />
        <path
          d="M286,120 C296,98 332,96 368,102 L368,116 L284,126 Z"
          className="controller-diagram__bumper"
        />
        <path
          d="M594,120 C584,98 548,96 512,102 L512,116 L596,126 Z"
          className="controller-diagram__bumper"
        />
        <path
          d="M284,118 C258,132 238,200 232,276 C228,334 252,366 280,364 C304,362 322,318 342,292 C368,266 400,268 440,268 C480,268 512,266 538,292 C558,318 576,362 600,364 C628,366 652,334 648,276 C642,200 622,132 596,118 C568,104 510,106 440,106 C370,106 312,104 284,118 Z"
          className="controller-diagram__chassis"
        />
        {/* Touchpad */}
        <path
          d="M382,112 L498,112 L490,174 C488,180 482,184 474,184 L406,184 C398,184 392,180 390,174 Z"
          className={cn("controller-diagram__touchpad", {
            "controller-diagram__touchpad--ps5": isDualSense,
          })}
        />
        <circle
          cx="440"
          cy="218"
          r="11"
          className="controller-diagram__guide"
        />
        <text
          x="440"
          y="222"
          textAnchor="middle"
          className="controller-diagram__guide-label"
        >
          PS
        </text>
      </g>
    );
  }

  return (
    <g className="controller-diagram__shell">
      <path
        d="M292,104 C298,74 326,70 364,80 L366,98 L290,112 Z"
        className="controller-diagram__trigger"
      />
      <path
        d="M588,104 C582,74 554,70 516,80 L514,98 L590,112 Z"
        className="controller-diagram__trigger"
      />
      <path
        d="M284,120 C294,98 332,94 370,100 L370,116 L282,126 Z"
        className="controller-diagram__bumper"
      />
      <path
        d="M596,120 C586,98 548,94 510,100 L510,116 L598,126 Z"
        className="controller-diagram__bumper"
      />
      <path
        d="M286,116 C256,134 238,202 234,274 C230,336 256,368 286,364 C310,360 326,314 352,292 C376,276 406,276 440,276 C474,276 504,276 528,292 C554,314 570,360 594,364 C624,368 650,336 646,274 C642,202 624,134 594,116 C564,102 508,104 440,104 C372,104 316,102 286,116 Z"
        className="controller-diagram__chassis"
      />
      <circle cx="440" cy="134" r="13" className="controller-diagram__guide" />
      <text
        x="440"
        y="138"
        textAnchor="middle"
        className="controller-diagram__guide-label"
      >
        {modelId === "switch_pro" ? "⌂" : "X"}
      </text>
    </g>
  );
}
