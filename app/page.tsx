import type { Metadata } from "next";
import LandingPage from "./components/landing/LandingPage";
import { pageMetadata } from "../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: { absolute: "Gold (XAUUSD) & Forex Signals — $1.50 a Signal, No Subscription | EasyPips AI" },
  description:
    "AI-assisted gold and forex signals with entry, stop loss and take profit on every signal. Standard signals unlock for 1 coin ($1.50), Premium for 2 coins. No subscription, losses shown in the public ledger. Educational analysis only.",
  path: "/",
});

// Mirrors the FAQ questions and answers shown on the landing page.
const faqData = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "What is an EasyPips coin?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Coins are how you unlock signals inside EasyPips. At launch pricing, 1 coin = $1.50. You buy a coin pack once and spend coins only on the signals you choose to unlock.",
      },
    },
    {
      "@type": "Question",
      name: "What is the difference between a Standard and a Premium signal?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "A Standard signal costs 1 coin and a Premium signal costs 2 coins. Premium signals are the higher-conviction setups that pass the full set of checks. Both show entry, stop loss and take profit so you can judge the plan before you trade.",
      },
    },
    {
      "@type": "Question",
      name: "How does USDT payment and coin crediting work?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Payment is manual: pay with USDT (TRC20), then submit your transaction hash on the pricing page with your Telegram username or email. Your payment is verified manually and your coins are credited to your account. Keep your transaction hash until your coins arrive, and contact support via the Help Center if anything looks wrong.",
      },
    },
    {
      "@type": "Question",
      name: "Is this financial advice?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. EasyPips provides educational market analysis and signal ideas, not personalised financial advice. Trading forex and gold carries substantial risk and you can lose money. Past or simulated performance does not guarantee future results.",
      },
    },
    {
      "@type": "Question",
      name: "Who places the trades?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "You do. EasyPips never trades on your account. You review each signal, decide whether it fits your plan and risk tolerance, and execute it yourself with your own broker.",
      },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqData) }}
      />
      <LandingPage />
    </>
  );
}
