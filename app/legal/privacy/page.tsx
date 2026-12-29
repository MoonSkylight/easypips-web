import PageTopNav from "../../components/PageTopNav";

export default function PrivacyPolicyPage() {
  return (
    <main className="ep-legal ep-app min-h-screen bg-[#000000] px-6 py-12 text-white">
      <div className="mx-auto mb-4 max-w-4xl"><PageTopNav /></div>
      <div className="mx-auto max-w-4xl rounded-3xl border border-white/10 bg-white/[0.04] p-8">
        <h1 className="text-4xl font-black text-cyan-300">Privacy Policy</h1>

        <p className="mt-6 text-slate-300">EasyPips AI respects user privacy and handles user information responsibly.</p>
        <p className="mt-4 text-slate-300">We may collect name, email address, login information, subscription information, trading preferences, Telegram details, device information, IP address, and usage analytics.</p>
        <p className="mt-4 text-slate-300">We use this information to provide platform access, deliver signals, process payments, improve security, prevent fraud, and improve the service.</p>
        <p className="mt-4 text-slate-300">EasyPips AI does not sell personal information to third parties.</p>
        <p className="mt-4 text-slate-300">Third-party services such as hosting providers, payment processors, analytics tools, email services, and Telegram integrations may process limited information required for platform operation.</p>
        <p className="mt-4 text-slate-300">Although reasonable security measures are used, no online system can guarantee complete security.</p>
        <p className="mt-4 text-slate-300">By using EasyPips AI, users consent to this Privacy Policy and the collection and use of information as described.</p>
      </div>
    </main>
  );
}
