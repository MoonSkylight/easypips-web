import type { Metadata } from "next";
import LandingPage from "./components/landing/LandingPage";

export const metadata: Metadata = {
  title: "EasyPips AI — Gold & Forex Signals with a Clear Plan",
  description:
    "AI-assisted gold and forex signals with entry, stop loss and take profit on every signal. Unlock Standard signals for 1 coin and Premium signals for 2 coins.",
};

export default function HomePage() {
  return <LandingPage />;
}
