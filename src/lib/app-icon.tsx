import { ImageResponse } from "next/og";

/** Renders the HybridTrack mark as a PNG at the given size (used for PWA and Apple icons). */
export function renderAppIcon(size: number) {
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background: "#c3ef3f" }}>
        <svg width={size * 0.72} height={size * 0.72} viewBox="0 0 48 48">
          <path d="M24 9a15 15 0 0 1 0 30" fill="none" stroke="#0f1311" strokeWidth="4" strokeLinecap="round" />
          <path d="M24 39a15 15 0 0 1 0-30" fill="none" stroke="#0f1311" strokeWidth="4" strokeLinecap="round" strokeDasharray="3 5" />
          <path d="M14 25h6l3-7 4 13 3-6h4" fill="none" stroke="#0f1311" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
