import { ImageResponse } from "next/og";

export const alt = "FXDADY — Free Gold (XAUUSD) & Forex Signals, No Sign-Up";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px",
          background: "linear-gradient(135deg, #fffdf5 0%, #fef3c7 55%, #fde68a 100%)",
          color: "#171717",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 44, fontWeight: 800, letterSpacing: 2, color: "#b45309" }}>
          FXDADY
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>
          Free Gold (XAUUSD) &amp; Forex Signals
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 36, color: "#404040" }}>
          Entry · Stop Loss · Take Profit on every signal. No sign-up.
        </div>
        <div style={{ display: "flex", marginTop: 44, fontSize: 30, fontWeight: 700, color: "#92400e" }}>
          www.fxdady.com — honest public ledger, losses shown
        </div>
      </div>
    ),
    size,
  );
}
