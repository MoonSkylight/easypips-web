import PageTopNav from "../../components/PageTopNav";

export default function TermsPage() {
  return (
    <main className="ep-legal ep-app min-h-screen bg-[#000000] px-6 py-12 text-white">
      <div className="mx-auto mb-4 max-w-4xl"><PageTopNav /></div>
      <div className="mx-auto max-w-4xl rounded-3xl border border-white/10 bg-white/[0.04] p-8">
        <h1 className="text-4xl font-black text-yellow-300">Terms of Service</h1>

        <p className="mt-6 text-slate-300">By using EasyPips AI, you agree to these Terms of Service.</p>
        <p className="mt-4 text-slate-300">EasyPips AI is an educational market analysis platform. We do not provide licensed financial advice or investment recommendations.</p>
        <p className="mt-4 text-slate-300">Users must use the platform lawfully and must not misuse, copy, resell, reverse engineer, or abuse any part of the service.</p>
        <p className="mt-4 text-slate-300">We may suspend or terminate accounts for fraud, abuse, payment failure, chargeback abuse, or violation of these terms.</p>
        <p className="mt-4 text-slate-300">Platform access, signals, reports, and AI outputs may be delayed, unavailable, inaccurate, incomplete, or interrupted.</p>
        <p className="mt-4 text-slate-300">All content, branding, systems, strategies, and platform materials remain the intellectual property of EasyPips AI unless otherwise stated.</p>
        <p className="mt-4 text-slate-300">EasyPips AI is not liable for trading losses, financial damages, missed opportunities, technical failures, broker issues, or market outcomes.</p>
        <p className="mt-4 text-slate-300">To the maximum extent permitted by law, our liability is limited to the amount paid by the user for the relevant service.</p>
      </div>
    </main>
  );
}
