import { type SVGProps, useId } from "react"

type MaxMessengerIconProps = SVGProps<SVGSVGElement> & {
  fill?: string
  /** "badge": full-color MAX gradient squircle (default for UI channels); "glyph": monochrome bubble (ideal on solid colored buttons) */
  variant?: "badge" | "glyph"
}

const MAX_BUBBLE_PATH =
  "M50.76 0c27.53 0 49.12 22.34 49.12 49.89S77.61 99.23 51.02 99.23c-9.43 0-14.01-1.33-21.37-6.54-.5-.36-1.2-.26-1.63.19-5.66 6.04-20.17 10.28-20.83 2.03C7.19 80.53 0 71.18 0 49.61 0 21.3 23.22 0 50.76 0m.77 24.55c-13.07-.68-23.26 8.39-25.51 22.58-1.86 11.75 1.44 26.07 4.26 26.8 1.2.3 4.08-1.9 6.18-3.88.4-.37.99-.44 1.45-.15 3.27 2 6.97 3.5 11.05 3.71 13.42.7 25.3-9.8 26-23.21.71-13.42-10.01-25.14-23.43-25.85"

export function MaxMessengerIcon({
  variant = "badge",
  fill,
  ...props
}: MaxMessengerIconProps) {
  const gradId = useId()

  if (variant === "glyph") {
    return (
      <svg
        aria-hidden="true"
        fill="none"
        viewBox="0 0 100 100"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          clipRule="evenodd"
          d={MAX_BUBBLE_PATH}
          fill={fill ?? "currentColor"}
          fillRule="evenodd"
        />
      </svg>
    )
  }

  return (
    <svg
      aria-hidden="true"
      fill="none"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <defs>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id={gradId}
          x1="2.5"
          x2="21.5"
          y1="21.5"
          y2="2.5"
        >
          <stop offset="0" stopColor="#00D9FF" />
          <stop offset="0.48" stopColor="#2F66FF" />
          <stop offset="1" stopColor="#8A2CFF" />
        </linearGradient>
      </defs>
      <rect fill={`url(#${gradId})`} height="24" rx="6.5" width="24" />
      <g transform="translate(3.85 3.85) scale(0.163)">
        <path
          clipRule="evenodd"
          d={MAX_BUBBLE_PATH}
          fill="#FFFFFF"
          fillRule="evenodd"
        />
      </g>
    </svg>
  )
}
