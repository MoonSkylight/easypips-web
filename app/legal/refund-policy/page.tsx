import PageTopNav from "../../components/PageTopNav";

export default function RefundPolicyPage() {
  return (
    <main className="ep-legal ep-app min-h-screen bg-[#000000] px-6 py-12 text-white">
      <div className="mx-auto mb-4 max-w-4xl"><PageTopNav /></div>
      <div className="mx-auto max-w-4xl rounded-3xl border border-white/10 bg-white/[0.04] p-8">
        <h1 className="text-4xl font-black text-yellow-300">Refund Policy</h1>

        <p className="mt-6 text-slate-300">EasyPips AI provides digital services, educational market analysis, AI-generated insights, and subscription-based platform access.</p>
        <p className="mt-4 text-slate-300">Due to the digital nature of the service, subscriptions, premium access, signals, educational content, AI analysis, and downloadable products are generally non-refundable once access has been granted.</p>
        <p className="mt-4 text-slate-300">Trading losses, market volatility, broker execution, slippage, poor trading outcomes, or user trading decisions are not valid grounds for refunds.</p>
        <p className="mt-4 text-slate-300">EasyPips AI does not guarantee profits, win rates, account growth, or trading success.</p>
        <p className="mt-4 text-slate-300">Users may cancel subscriptions at any time. Cancellation stops future billing but does not automatically refund previous payments.</p>
        <p className="mt-4 text-slate-300">Refund requests may be reviewed case by case for exceptional issues such as duplicate billing or major technical platform failure.</p>
        <p className="mt-4 text-slate-300">Refund abuse, chargeback abuse, fraud, or misuse of the platform may result in suspension or termination.</p>
      </div>
    </main>
  );
}
