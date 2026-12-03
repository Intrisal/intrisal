export type Flashcard = readonly [
  cover: readonly [title: string, mark: string, hue: number],
  question: string,
  answer: string,
  example: string,
  why: string,
  check?: readonly [question: string, options: readonly [string, string], correct: 0 | 1, explanation: string],
  more?: string,
];

type Deck = {
  id: string;
  title: string;
  cards: readonly Flashcard[];
};

export const learnDecks: readonly Deck[] = [
  {
    id: "investing",
    title: "Investing 101",
    cards: [
      [["A piece of a company", "1%", 42], "What is a stock?", "A stock represents a small piece of ownership in a company. One unit of that ownership is called a share.", "If a company has 100 shares and you own one, you own 1% of the company.", "A share can gain or lose value as people change what they are willing to pay for it."],
      [["Stock indexes", "01–100", 171], "What is a stock index?", "An index tracks a group of stocks as a single number.", "An index of technology companies can show how that group moved today.", "An index gives you a quick view of a market or industry without checking every stock."],
      [["S&P 500", "500", 215], "What is the S&P 500?", "The S&P 500 is an index of about 500 large U.S. companies. Bigger companies generally have more influence on how it moves.", "When several of the largest companies rise, the index can rise even if some smaller members fall.", "It gives investors a widely used view of how large U.S. stocks are doing."],
      [["The benchmark", "3 pts", 263], "Why use the S&P 500 as a benchmark?", "A benchmark is a reference point. Comparing returns over the same period gives you context for how an investment performed.", "If your investment gained 6% and the S&P 500 gained 9% over the same year, your investment gained money and trailed the benchmark by 3 percentage points.", "Choose a benchmark that reflects what you own. The S&P 500 is most relevant to large U.S. stocks.",
        ["Which comparison is fairer?", ["Your one-month return against the index’s one-year return", "Your one-year return against the index’s return over that same year"], 1, "Use the same dates and compare returns that treat dividends consistently."]],
      [["Market cap", "$200M", 156], "What is market cap?", "Market capitalization is the total market value of a company’s outstanding shares. Multiply its share price by the number of shares.", "10 million shares × $20 per share = $200 million in market cap.", "Market cap gives you a sense of company size. The price of a single share leaves out how many shares exist."],
      [["Inside an ETF", "ETF", 326], "What is an ETF?", "An exchange-traded fund holds a collection of investments and trades on an exchange like a stock.", "An ETF that tracks the S&P 500 aims to follow the performance of that index.", "A single ETF can give you exposure to many companies. What you own depends on what the fund holds."],
      [["Investment returns", "+7%", 107], "What is an investment return?", "Return measures what you gained or lost compared with your starting investment. Total return includes changes in price and any payouts, such as dividends.", "A $100 investment that rises to $105 and pays $2 in dividends has a 7% total return before fees and taxes.", "Return puts different investments on a comparable scale, even when their starting prices differ."],
      [["Risk and diversification", "1 → 10", 15], "What are risk and diversification?", "Risk is the chance that an investment turns out differently than expected, including losing money. Diversification means spreading your money across investments.", "Owning companies in several industries reduces the impact that one company’s bad news can have on your portfolio.", "Spreading your investments can reduce dependence on any one company. Broad markets can still fall together."],
      [["Price to earnings", "20×", 191], "What does P/E stand for?", "Price-to-earnings (P/E) compares a stock’s share price with the company’s profit per share.", "A $60 share price divided by $3 of earnings per share gives a P/E of 20×.", "P/E shows how much investors are paying per dollar of earnings. Growth, risk, and unusual earnings can change how you interpret it."],
    ],
  },
  {
    id: "fundamentals",
    title: "Company Fundamentals",
    cards: [
      [["Revenue", "$2,000", 139], "What is revenue?", "Revenue is the money a business earns from sales before subtracting expenses.", "A shop sells 100 items for $20 each. It records $2,000 in revenue.", "Revenue shows the scale of a business and whether sales are growing."],
      [["Operating vs. net income", "$30 → $20", 35], "What are operating income and net income?", "Operating income is profit after the costs of running the business. Net income also includes items such as interest and taxes.", "A company has $30 of operating income and pays $10 in interest and taxes. With no other items, net income is $20.", "Looking at both helps you see where profit changes are coming from."],
      [["Profit margin", "20%", 165], "What is profit margin?", "Net profit margin is the percentage of revenue left as net profit.", "A business earns $20 after all expenses on $100 of revenue. Its net profit margin is 20%.", "Margins make it easier to compare profitability across businesses of different sizes."],
      [["Diluted EPS", "$2 / share", 216], "What is diluted EPS?", "Diluted earnings per share divides earnings available to common shareholders by a share count that includes the effect of potential extra shares, such as certain employee stock awards.", "$100 million of earnings divided by 50 million diluted shares gives $2 of diluted EPS.", "It shows how much profit corresponds to one share and helps explain changes in P/E."],
      [["Free cash flow", "$70", 289], "What is free cash flow?", "A common measure of free cash flow is cash from running the business minus spending on long-lived assets, such as equipment. That spending is called capital expenditure, or capex.", "If operations bring in $100 in cash and equipment costs $30, free cash flow is $70.", "It helps show how much cash is left after the business pays for those investments."],
      [["Capex intensity", "20 / 100", 11], "What is capex intensity?", "Capex intensity is capital expenditure divided by revenue. It shows how much a business spends on long-lived assets relative to sales.", "$20 of capex on $100 in revenue gives 20% capex intensity.", "This ratio helps you see how investment spending changes as the business grows."],
      [["Trailing twelve months", "4 quarters", 252], "What does TTM mean?", "TTM means trailing twelve months. For a quarterly figure like revenue, a TTM value typically adds the latest four reported quarters.", "Quarterly sales of $20, $25, $30, and $35 add up to $110 in TTM revenue.", "Using a full year smooths seasonal swings. Comparing it with the previous twelve-month period gives you TTM revenue growth.",
        ["Which period is used for TTM revenue?", ["The latest four reported quarters", "The next four quarters of expected revenue"], 0, "TTM describes a period that has already happened."]],
    ],
  },
  {
    id: "valuation",
    title: "Valuation",
    cards: [
      [["Valuation basics", "10× vs. 25×", 237], "What is valuation?", "Valuation is the process of estimating what a business or its shares are worth. A valuation multiple compares what investors pay with a measure of the business, such as its earnings.", "Two stocks trade at $50. One earns $5 a share and the other earns $2 a share. Their P/E ratios are 10× and 25×.", "Multiples give a share price more context. Growth and risk can explain why two companies trade at different multiples."],
      [["Adjusted TTM P/E", "20×", 294], "What is adjusted TTM P/E?", "It divides the share price by adjusted earnings per share over the last twelve months. Adjustments aim to make earnings more representative by excluding selected items, such as a one-time gain.", "At a $60 share price and $3 in adjusted TTM earnings per share, adjusted P/E is 20×.", "Adjustments can make comparisons clearer. Check which items were removed, since methods can differ."],
      [["Forward P/E", "15×", 211], "What is forward P/E?", "Forward P/E uses expected future earnings per share. Trailing P/E uses earnings from a period that has already ended.", "At $60 a share and $4 in expected earnings per share next year, forward P/E is 15×.", "Estimates help put expectations in context, but actual earnings can come in higher or lower."],
      [["EV/NOPAT", "10×", 155], "What is EV/NOPAT?", "EV stands for enterprise value, a measure of business value that takes debt and cash into account. NOPAT is net operating profit after taxes. Divide EV by NOPAT to see the value placed on each dollar of after-tax operating profit.", "$500 million of enterprise value divided by $50 million in NOPAT gives 10×.", "It links business value to profit from operations and gives you another view alongside P/E."],
      [["Historical valuation", "−20%", 324], "How does Intrisal compare valuations?", "Intrisal compares each company’s current EV/NOPAT and adjusted P/E with their own historical medians. The median is the middle value when the numbers are sorted.", "If current adjusted P/E is 16× and its historical median is 20×, the multiple is 20% below its median.", "This comparison shows how today’s multiples stack up against the company’s own history.",
        undefined, "The overall valuation gives 70% weight to the EV/NOPAT gap and 30% to the adjusted P/E gap. A combined gap between −10% and +10%, inclusive, is labeled Fair Value."],
      [["Multiple compression", "20× → 15×", 15], "What is multiple compression?", "Multiple compression happens when investors pay fewer dollars for each dollar of earnings.", "If a company keeps earning $5 per share and its P/E falls from 20× to 15×, its implied share price falls from $100 to $75.", "A stock price can fall even when earnings stay the same.",
        ["With earnings unchanged, what happens when the P/E falls?", ["The implied share price rises", "The implied share price falls"], 1, "Share price equals earnings per share multiplied by P/E."]],
    ],
  },
  {
    id: "graph",
    title: "Reading the Graph",
    cards: [
      [["Closing price", "$50", 43], "What is the closing price?", "The closing price is the price recorded at the close of the regular trading session.", "A stock trades at $48 in the morning and finishes the session at $50. Its closing price is $50.", "Using the close gives you a consistent point for comparing trading days."],
      [["Moving averages", "50 / 200", 178], "What are the 50-day and 200-day moving averages?", "A simple moving average (SMA) averages closing prices over recent trading sessions. A 50-day SMA reacts faster than a 200-day SMA because it uses a shorter window.", "If the latest 50 closes average $100, the 50-day SMA is $100. The average changes as each new close replaces the oldest one.", "The averages smooth day-to-day swings and help you see shorter and longer trends.",
        ["Which average usually responds faster to a price change?", ["The 50-day average", "The 200-day average"], 0, "The latest price gets more weight in the shorter average."]],
      [["Chart timeframes", "3M · 1Y", 237], "How does a timeframe change the graph?", "The timeframe chooses how much price history you see and the period used for the displayed return.", "A stock can be up over three months and down over one year if it recently recovered from a larger drop.", "Looking at more than one timeframe helps you put a recent move in context."],
      [["52-week range", "$80–$120", 117], "What is the 52-week range?", "The 52-week range shows the low and high over roughly the past year. The marker shows where the latest price sits between them.", "With a low of $80 and high of $120, a $100 price sits halfway across the range.", "It gives recent price context. A price near either end can keep moving beyond that level."],
      [["Intrisal’s signal", "Buy · Hold", 282], "How does Intrisal’s signal work?", "Intrisal combines price relative to its moving averages, revenue growth, and valuation when the relevant data is available.", "If the valuation inputs are missing, the graph can use the moving averages to determine a signal. The revenue growth rule still applies when growth data is available.", "A signal is a summary of the app’s rules. The graph, fundamentals, and valuation show the inputs behind it."],
    ],
  },
];
