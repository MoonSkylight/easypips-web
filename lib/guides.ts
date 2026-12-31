export type Guide = {
  slug: string;
  title: string;
  description: string;
  updated: string;
  intro: string;
  sections: Array<{ heading: string; body: string[] }>;
  faqs: Array<{ q: string; a: string }>;
};

export const GUIDES: Guide[] = [
  {
    slug: "free-gold-signals",
    title: "Free Gold Signals (XAUUSD): What to Look For Before You Follow One",
    description:
      "How free gold (XAUUSD) signals work, what every signal should show — entry, stop loss, take profit — and how to check a provider's public results ledger before trusting it.",
    updated: "2026-12-31",
    intro:
      "A gold signal is only useful if you can act on it and check it afterwards. That means every call should state the direction, the entry price, the stop loss and at least one take-profit level before the move happens — not after. This guide explains how to judge any free XAUUSD signal service, including FXDADY, on evidence rather than screenshots.",
    sections: [
      {
        heading: "What every gold signal should show",
        body: [
          "Direction and pair: BUY or SELL on XAU/USD, stated plainly. Entry: the price the idea is valid from, so you can tell whether you are chasing. Stop loss: the price that proves the idea wrong — a signal without one is an opinion, not a plan. Take profit: one or more targets, ideally expressed in R (multiples of the risk) so results can be compared across trades with different stop sizes.",
          "FXDADY publishes all of these on every card, together with a Setup Score that rates setup quality. The Setup Score is not a win probability and is labelled that way on the site.",
        ],
      },
      {
        heading: "Check the ledger, including the losses",
        body: [
          "The fastest way to judge a signal provider is its closed-trade record. Look for a public ledger that shows losing trades next to winning ones, with results in R rather than cherry-picked pips. A provider showing only wins, or a win rate with no sample size and no risk-reward, is marketing — not evidence.",
          "FXDADY keeps its full ledger public on the Results tab: wins, losses, protected runners and superseded calls are all shown, and superseded duplicates are excluded from win/loss and R so the numbers cannot be padded.",
        ],
      },
      {
        heading: "Free should mean free",
        body: [
          "Many 'free' gold signal channels are funnels: the free calls are delayed, incomplete, or missing the stop loss, and the real levels sit behind a paid VIP group. Before following any free service, confirm the signals are fully unlocked, published in real time, and do not require a deposit with a specific broker to see the levels.",
          "FXDADY is currently free with no sign-up, no login and no card. If anyone asks you to pay for FXDADY signals right now, they are not FXDADY.",
        ],
      },
      {
        heading: "Gold moves fast — timing matters",
        body: [
          "XAU/USD can move several dollars in a minute around London and New York session opens and high-impact news. A signal you see late may already be far from its entry, which changes the risk-reward completely. Prefer services that timestamp signals, show the live price next to the entry, and show live profit/loss from entry so you can see instantly whether the trade is still valid.",
        ],
      },
    ],
    faqs: [
      {
        q: "Are FXDADY gold signals really free?",
        a: "Yes. Signals are fully unlocked with no sign-up, login or card. Anyone charging for FXDADY signals right now is not FXDADY.",
      },
      {
        q: "What does a gold signal include?",
        a: "Direction (BUY/SELL), entry, stop loss, take-profit levels, timeframe, grade and a Setup Score for setup quality — not a win probability.",
      },
      {
        q: "Can gold signals guarantee profit?",
        a: "No. Gold trading is high risk and losses happen. FXDADY shows its losses in the public ledger and provides educational analysis only, not financial advice.",
      },
    ],
  },
  {
    slug: "how-to-read-a-forex-signal",
    title: "How to Read a Forex Signal: Entry, Stop Loss, Take Profit and R",
    description:
      "A plain-English guide to reading a forex or gold signal card: entry, stop loss, TP1/TP2/TP3, R multiples, protected runners and Setup Score explained.",
    updated: "2026-12-31",
    intro:
      "Every FXDADY signal card uses the same fields. Once you can read one card, you can read all of them — and you can compare any provider's results fairly. Here is what each field means and how traders actually use it.",
    sections: [
      {
        heading: "Entry, stop loss and take profit",
        body: [
          "The entry is the price the trade idea is built around. The stop loss is where the idea is proven wrong and the trade closes for a controlled loss. Take-profit levels (TP1, TP2, TP3) are staged targets: many traders close part of the position at TP1 and let the rest run toward TP2 and TP3.",
          "When TP1 is hit, FXDADY marks the trade as protected: the secured profit is recorded separately from closed results, and the runner finalises at its highest secured target if price returns to entry. That keeps the public ledger honest instead of letting a protected win quietly become a loss.",
        ],
      },
      {
        heading: "What R means",
        body: [
          "R is the distance from entry to stop loss — your unit of risk. A result of +2R means the trade made twice what it risked; -1R means it lost exactly the planned risk. Measuring in R stops providers hiding behind big pip numbers on trades that risked even more, and it lets you compare gold, forex and crypto signals on one scale.",
        ],
      },
      {
        heading: "Grade and Setup Score",
        body: [
          "The grade and Setup Score rate how clean the setup is — trend alignment, location, momentum and confluence. A higher score means a higher-quality setup, not a guaranteed outcome and not a win probability. Even the best-looking setups lose regularly, which is why position sizing matters more than any single signal.",
        ],
      },
      {
        heading: "Live profit/loss on the card",
        body: [
          "FXDADY cards show the live price and the live profit/loss from entry in pips or points, R and percent. If price has already run far past the entry, the remaining reward to TP1 may no longer justify the risk to the stop — the live figures let you see that before you act, instead of after.",
        ],
      },
    ],
    faqs: [
      {
        q: "What is TP1, TP2 and TP3?",
        a: "Staged take-profit targets. TP1 is the first target, TP2 and TP3 are further targets for the remaining position.",
      },
      {
        q: "What does +2R mean?",
        a: "The trade made twice the amount it risked (entry to stop loss). R lets you compare results fairly across pairs and stop sizes.",
      },
      {
        q: "Is the Setup Score a win probability?",
        a: "No. It rates setup quality out of 100. It is not a probability of winning and is labelled that way on FXDADY.",
      },
    ],
  },
  {
    slug: "xauusd-trading-sessions",
    title: "XAUUSD Trading Sessions: When Gold Actually Moves",
    description:
      "Gold (XAUUSD) behaviour by session — Asia, London and New York — when volatility and spreads are best for signal trading, and when to be careful around news.",
    updated: "2026-12-31",
    intro:
      "Gold does not move evenly through the day. Most of the clean directional moves happen when London and New York are active, while the Asian session is often range-bound. Knowing the session clock helps you judge whether a signal has the volatility it needs to reach its targets.",
    sections: [
      {
        heading: "Asia: range and liquidity building",
        body: [
          "During the Asian session gold often builds a range. That range matters: sweeps above or below it during London are a classic trigger for reversal and continuation setups. But trading inside a quiet Asian range with wide targets usually means slow, choppy progress and spreads that eat a bigger share of the move.",
        ],
      },
      {
        heading: "London: the first real move",
        body: [
          "London open brings European volume and frequently the first decisive break of the Asian range. Spreads tighten, candles get follow-through, and signals published into London have the volatility to reach TP1 and beyond. False breaks are common in the first minutes, so confirmation matters.",
        ],
      },
      {
        heading: "New York: highest volume, biggest risk",
        body: [
          "The London–New York overlap and the US data window produce gold's largest moves — and its fastest reversals. US inflation, jobs and Federal Reserve events can move XAU/USD violently in both directions within minutes. Check the economic calendar before acting on any signal near a high-impact release, and expect slippage around the print.",
          "FXDADY shows a real economic news calendar on the site and timestamps every signal, so you can see the session and news context of each call.",
        ],
      },
      {
        heading: "Weekends and holidays",
        body: [
          "Gold markets close over the weekend and thin out on holidays. Prices can gap on reopen, and thin holiday liquidity makes spreads wider and moves less reliable. A signal that would be clean midweek can be poor value in a holiday market — when in doubt, wait for normal liquidity.",
        ],
      },
    ],
    faqs: [
      {
        q: "When is gold most volatile?",
        a: "Typically the London session and especially the London–New York overlap, plus around major US economic releases.",
      },
      {
        q: "Should I trade gold signals during the Asian session?",
        a: "It can work for range strategies, but directional signals usually need London or New York volatility to reach their targets. Check spreads and target distance.",
      },
      {
        q: "Why do gold prices gap on Monday?",
        a: "Weekend news reprices gold while the market is closed, so the reopening price can jump from Friday's close.",
      },
    ],
  },
  {
    slug: "risk-management-for-signal-traders",
    title: "Risk Management for Signal Traders: Position Sizing in R",
    description:
      "How to size positions when following gold and forex signals: risk per trade, R multiples, drawdown maths, and why no signal service can replace risk management.",
    updated: "2026-12-31",
    intro:
      "Signals decide direction; risk management decides whether you survive the losing streak that every strategy eventually has. This guide covers the simple maths that keeps signal trading sustainable.",
    sections: [
      {
        heading: "Risk a fixed fraction per trade",
        body: [
          "Most disciplined traders risk a small fixed percentage of their account on each trade — commonly 0.5% to 1% — calculated from the distance between entry and stop loss. If the stop is wide, the position size goes down; if the stop is tight, size goes up. The dollar risk stays constant, so no single signal can do serious damage.",
        ],
      },
      {
        heading: "Think in R, not pips or dollars",
        body: [
          "Recording results in R (multiples of risk) tells you whether a strategy actually works. A service winning 50% of trades at +2R average wins and -1R losses is profitable; one winning 80% at +0.2R wins and -1R losses is not. Always ask for average R and maximum drawdown next to any win rate.",
          "FXDADY reports its ledger in R with losses included, so you can run this maths yourself on real closed trades.",
        ],
      },
      {
        heading: "Expect losing streaks",
        body: [
          "Even a strategy that wins 60% of the time will regularly lose four or five trades in a row. At 1% risk per trade that is a manageable 4–5% drawdown. At 10% risk per trade the same streak can halve the account. Position size, not signal quality, is what turns a normal streak into a disaster.",
        ],
      },
      {
        heading: "Never chase a missed entry",
        body: [
          "If price has already moved most of the way to TP1, entering late keeps the full stop-loss risk for a fraction of the reward. Skipping a trade costs nothing. The next setup is always coming, and preserving capital is what lets you take it.",
        ],
      },
    ],
    faqs: [
      {
        q: "How much should I risk per signal?",
        a: "Many traders use 0.5–1% of account equity per trade, sized from the entry-to-stop distance. This is educational information, not financial advice.",
      },
      {
        q: "Is a high win rate enough?",
        a: "No. Win rate without average R and drawdown is meaningless. An 80% win rate can still lose money if losses are much bigger than wins.",
      },
      {
        q: "What is drawdown?",
        a: "The peak-to-trough fall in account equity. It measures the worst losing period you must be able to sit through.",
      },
    ],
  },
];

export function getGuide(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
