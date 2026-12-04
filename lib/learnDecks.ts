export type LearnTerm = {
  readonly term: string;
  readonly meaning: string;
};

export type LearnCheck = {
  readonly question: string;
  readonly options: readonly [string, string];
  readonly correct: 0 | 1;
  readonly explanation: string;
};

export type LearnLessonId =
  | "stock"
  | "index"
  | "sp500"
  | "benchmark"
  | "market-cap"
  | "etf"
  | "return"
  | "diversification"
  | "pe"
  | "revenue"
  | "income"
  | "profit-margin"
  | "diluted-eps"
  | "fcf"
  | "capex-intensity"
  | "ttm"
  | "valuation"
  | "adjusted-pe"
  | "forward-pe"
  | "ev-nopat"
  | "intrisal-valuation"
  | "multiple-compression"
  | "closing-price"
  | "moving-averages"
  | "timeframes"
  | "week-range"
  | "intrisal-signal";

export type LearnLesson = {
  readonly id: LearnLessonId;
  readonly cover: readonly [title: string, mark: string, hue: number];
  readonly question: string;
  readonly summary: string;
  readonly analogy: readonly [heading: string, body: string];
  readonly example: string;
  readonly terms: readonly LearnTerm[];
  readonly why: string;
  readonly more?: string;
  readonly check?: LearnCheck;
};

export type LearnDeck = {
  readonly id: "investing" | "fundamentals" | "valuation" | "graph";
  readonly title: string;
  readonly subtitle: string;
  readonly cards: readonly LearnLesson[];
};

export const learnDecks: readonly LearnDeck[] = [
  {
    id: "investing",
    title: "Investing 101",
    subtitle: "The core building blocks of stocks, indexes, funds, and risk.",
    cards: [
      {
        id: "stock",
        cover: ["A piece of a company", "1%", 42],
        question: "What is a stock?",
        summary:
          "A stock is a small piece of ownership in a real company. When you buy a share, you become a part-owner of that business and its future profits.",
        analogy: [
          "Think of a pizza",
          "Imagine a neighborhood bakery split into 100 equal slices. Buying one slice means you own 1% of the bakery. If the bakery becomes more popular and valuable, your slice is worth more too.",
        ],
        example:
          "If a company is divided into 100 shares and you buy 1 share, you own 1% of the company. If buyers later value the company higher, your share price rises.",
        terms: [
          { term: "Share", meaning: "A single unit of ownership in a company." },
          { term: "Shareholder", meaning: "Anyone who owns at least one share of a company." },
        ],
        why: "Understanding that a stock is a real business, not just a number on a screen, helps you focus on how well the company is actually doing.",
      },
      {
        id: "index",
        cover: ["Stock indexes", "01–100", 171],
        question: "What is a stock index?",
        summary:
          "A stock index tracks a group of stocks and blends their movements into one single number so you can see how the group is doing at a glance.",
        analogy: [
          "Think of a class average",
          "Instead of checking 30 separate test scores to see how a class did, you look at the class average. A stock index does the same thing for a group of companies.",
        ],
        example:
          "If most tech companies rise today while a few dip slightly, a tech stock index summarizes the overall mood in one move, such as +1.4%.",
        terms: [
          { term: "Index", meaning: "A single score that tracks a chosen group of stocks." },
          { term: "Sector", meaning: "A group of companies in the same industry, like healthcare or technology." },
        ],
        why: "Indexes save time and give you a quick temperature check on the overall market or a specific industry.",
      },
      {
        id: "sp500",
        cover: ["S&P 500", "500", 215],
        question: "What is the S&P 500?",
        summary:
          "The S&P 500 is an index that tracks roughly 500 of the largest public companies in the United States. Bigger companies carry more weight in how the index moves.",
        analogy: [
          "Think of a weighted group project",
          "If the largest companies do well, they pull the whole score up, much like a major exam counting more toward your final grade than a short quiz.",
        ],
        example:
          "When several giant companies gain 3% on the same day, the S&P 500 can finish up even if dozens of smaller companies in the index drop slightly.",
        terms: [
          { term: "Weight", meaning: "How much influence a single company has on an index." },
          { term: "Large-cap", meaning: "A large, established company with a high total market value." },
        ],
        why: "When people say “the market is up today,” they are usually talking about the S&P 500.",
      },
      {
        id: "benchmark",
        cover: ["The benchmark", "3 pts", 263],
        question: "Why use the S&P 500 as a benchmark?",
        summary:
          "A benchmark is a measuring stick. Comparing your investment against the S&P 500 over the exact same time period shows whether you beat or trailed the broad market.",
        analogy: [
          "Think of a pace runner",
          "Running a mile in 8 minutes sounds good, but comparing your time against the average runner on the same course tells you how strong that pace really is.",
        ],
        example:
          "If your stock gained 6% this year while the S&P 500 gained 9% over the same year, you made money, but you trailed the market by 3 percentage points.",
        terms: [
          { term: "Benchmark", meaning: "A standard index used as a point of comparison." },
          { term: "Percentage point", meaning: "The simple difference between two percentages (9% minus 6% is 3 percentage points)." },
        ],
        why: "A gain on its own lacks context. Comparing against a matching benchmark tells you whether picking an individual stock actually paid off.",
        check: {
          question: "Which comparison is fairer?",
          options: [
            "Your one-month return against the index’s one-year return",
            "Your one-year return against the index’s return over that same year",
          ],
          correct: 1,
          explanation: "Always compare the exact same dates so you are measuring performance under the same market conditions.",
        },
      },
      {
        id: "market-cap",
        cover: ["Market cap", "$200M", 156],
        question: "What is market cap?",
        summary:
          "Market cap (short for market capitalization) is the total price tag of an entire company on the stock market. You find it by multiplying the share price by the total number of shares.",
        analogy: [
          "Think of pizza slices again",
          "A $20 slice from a 4-slice pizza costs $80 total. A $10 slice from a 20-slice pizza costs $200 total. The cheaper slice actually comes from the bigger, more expensive pizza.",
        ],
        example:
          "A company with 10 million shares trading at $20 each has a market cap of $200 million (10M × $20 = $200M).",
        terms: [
          { term: "Market cap", meaning: "Share price multiplied by total shares, giving the whole company’s market value." },
          { term: "Share count", meaning: "The total number of shares a company has issued." },
        ],
        why: "A low share price does not mean a company is “cheap,” and a high share price does not mean it is “big.” Market cap tells you the company’s true size.",
      },
      {
        id: "etf",
        cover: ["Inside an ETF", "ETF", 326],
        question: "What is an ETF?",
        summary:
          "An ETF (exchange-traded fund) is a ready-made basket of many investments, such as hundreds of stocks, that you can buy or sell in a single click, just like one stock.",
        analogy: [
          "Think of a fruit basket",
          "Instead of walking through the store picking out apples, berries, and oranges one by one, you buy one pre-packed basket that gives you a bit of everything.",
        ],
        example:
          "Buying one share of an S&P 500 ETF immediately spreads your money across about 500 large U.S. companies.",
        terms: [
          { term: "ETF", meaning: "Exchange-traded fund, a single tradable fund that holds a group of investments." },
          { term: "Holdings", meaning: "The individual stocks or assets inside a fund or portfolio." },
        ],
        why: "ETFs let beginners own a wide slice of the market in one purchase instead of researching dozens of individual companies.",
      },
      {
        id: "return",
        cover: ["Investment returns", "+7%", 107],
        question: "What is an investment return?",
        summary:
          "Return measures how much money an investment gained or lost compared with what you put in. Total return counts both the change in share price and any cash payouts, such as dividends.",
        analogy: [
          "Think of a rental apartment",
          "If you buy a property and its value rises while it also pays you rent, your true profit is both the price increase and the rent you collected.",
        ],
        example:
          "If you invest $100, the stock rises to $105, and it pays you $2 in dividends, you end with $107, which is a +7% total return before fees and taxes.",
        terms: [
          { term: "Total return", meaning: "Price gain (or loss) plus dividends, shown as a percentage of what you started with." },
          { term: "Dividend", meaning: "A cash payout some companies share with stockholders from their profits." },
        ],
        why: "Percentages put every investment on the same scale, making it easy to compare a $50 stock with a $500 stock.",
      },
      {
        id: "diversification",
        cover: ["Risk and diversification", "1 → 10", 15],
        question: "What are risk and diversification?",
        summary:
          "Risk is the chance that an investment performs worse than you hoped, including losing value. Diversification means spreading your money across different companies and industries so one bad outcome hurts less.",
        analogy: [
          "Don’t put all your eggs in one basket",
          "If you carry all your eggs in one bag and trip, you lose everything. Spreading them across several bags protects you if one drops.",
        ],
        example:
          "If you own 10 companies across tech, healthcare, groceries, and energy, one company’s bad quarter will not wipe out your whole portfolio.",
        terms: [
          { term: "Risk", meaning: "The uncertainty that an investment could lose value or fall short of expectations." },
          { term: "Diversification", meaning: "Spreading money across multiple unrelated investments to soften individual setbacks." },
        ],
        why: "Diversification protects you from single-company surprises, though the whole stock market can still dip together during recessions.",
      },
      {
        id: "pe",
        cover: ["Price to earnings", "20×", 191],
        question: "What does P/E stand for?",
        summary:
          "P/E stands for price-to-earnings. It compares a stock’s price with the yearly profit the company makes for each share, showing how many dollars investors pay for $1 of annual profit.",
        analogy: [
          "Think of buying a coffee stand",
          "If a coffee stand makes $3,000 a year in profit and sells for $60,000, you are paying 20 times its yearly profit, which is a P/E of 20×.",
        ],
        example:
          "A stock priced at $60 with $3 of yearly earnings per share has a P/E of 20× ($60 ÷ $3 = 20).",
        terms: [
          { term: "Earnings", meaning: "The profit a company has left after paying all its bills." },
          { term: "Multiple", meaning: "A ratio like 20× that compares a stock’s price to a business number like profit." },
        ],
        why: "P/E gives you a fast way to judge whether a stock looks expensive or reasonable relative to the profit it earns.",
      },
    ],
  },
  {
    id: "fundamentals",
    title: "Company Fundamentals",
    subtitle: "How to read a business’s sales, profits, and cash flow without accounting jargon.",
    cards: [
      {
        id: "revenue",
        cover: ["Revenue", "$2,000", 139],
        question: "What is revenue?",
        summary:
          "Revenue is the total amount of money a company brings in from selling its products or services, before any expenses are subtracted.",
        analogy: [
          "Think of a cash register at closing time",
          "Every dollar customers hand over during the day goes into the register. That total is revenue, before you pay for ingredients, rent, or staff.",
        ],
        example:
          "If a shop sells 100 jackets for $20 each, it records $2,000 in revenue.",
        terms: [
          { term: "Revenue", meaning: "Total sales brought in by a business before expenses. Also called the “top line.”" },
          { term: "Revenue growth", meaning: "How fast a company’s sales are rising compared with an earlier period." },
        ],
        why: "Steady revenue growth shows that real customers keep buying more of what the company sells.",
      },
      {
        id: "income",
        cover: ["Operating vs. net income", "$30 → $20", 35],
        question: "What are operating income and net income?",
        summary:
          "Operating income is the profit left after paying the everyday costs of running the business. Net income goes one step further and also subtracts interest on debt and taxes.",
        analogy: [
          "Think of your paycheck",
          "Operating income is what you earn from your job after work expenses. Net income is your final take-home pay after taxes and loan payments.",
        ],
        example:
          "If a company earns $100 in sales, spends $70 running the business ($30 operating income), and pays $10 in interest and taxes, its net income is $20.",
        terms: [
          { term: "Operating income", meaning: "Profit from core business operations before interest and taxes." },
          { term: "Net income", meaning: "Final profit left after every expense, interest payment, and tax. Also called the “bottom line.”" },
        ],
        why: "Looking at both shows whether profit grew because the business itself improved, or just because of a lower tax bill.",
      },
      {
        id: "profit-margin",
        cover: ["Profit margin", "20%", 165],
        question: "What is profit margin?",
        summary:
          "Net profit margin is the percentage of every sales dollar that a company actually keeps as profit after paying all of its expenses.",
        analogy: [
          "Think of keeping change from a dollar",
          "If a lemonade stand collects $1.00 from a customer, spends 80¢ on lemons, cups, and ice, and pockets 20¢, its profit margin is 20%.",
        ],
        example:
          "A business that keeps $20 in net profit from $100 in revenue has a 20% profit margin ($20 ÷ $100).",
        terms: [
          { term: "Net profit margin", meaning: "Net income divided by revenue, expressed as a percentage." },
          { term: "Efficiency", meaning: "How well a company turns sales into actual profit." },
        ],
        why: "Profit margins let you compare a small shop with a giant corporation fairly, because both are measured per dollar of sales.",
      },
      {
        id: "diluted-eps",
        cover: ["Diluted EPS", "$2 / share", 216],
        question: "What is diluted EPS?",
        summary:
          "Diluted EPS (earnings per share) shows how much of a company’s profit belongs to a single share, even after counting extra shares that could be created from employee stock awards.",
        analogy: [
          "Think of splitting a dinner tip jar",
          "If $100 is split among 45 workers, each gets $2.22. If 5 more workers with valid claims join the split (50 total), each share drops to $2.00. Diluted EPS shows that conservative number.",
        ],
        example:
          "$100 million in profit divided across 50 million diluted shares equals $2.00 of diluted EPS.",
        terms: [
          { term: "EPS", meaning: "Earnings per share, which is a company’s profit divided by its share count." },
          { term: "Dilution", meaning: "When new shares are added, spreading the same profit across more shares." },
        ],
        why: "Diluted EPS gives you a realistic view of profit per share without ignoring stock awards that could shrink your slice later.",
      },
      {
        id: "fcf",
        cover: ["Free cash flow", "$70", 289],
        question: "What is free cash flow?",
        summary:
          "Free cash flow is the real cash left over after a company pays its day-to-day bills and buys the equipment, buildings, or servers it needs to keep running.",
        analogy: [
          "Think of your monthly budget",
          "After your paycheck arrives and you pay rent, groceries, and car repairs, whatever cash is left in your checking account to save or spend freely is your free cash flow.",
        ],
        example:
          "If a company’s operations generate $100 in cash and it spends $30 on new equipment, its free cash flow is $70.",
        terms: [
          { term: "Operating cash flow", meaning: "Actual cash collected from running the business." },
          { term: "Capex", meaning: "Capital expenditure, or money spent on long-lasting assets like factories, stores, or servers." },
        ],
        why: "Accounting profit can sometimes look rosy on paper, while free cash flow shows the actual cash a company can use to pay dividends, cut debt, or grow.",
      },
      {
        id: "capex-intensity",
        cover: ["Capex intensity", "20 / 100", 11],
        question: "What is capex intensity?",
        summary:
          "Capex intensity measures how much of a company’s revenue must be poured back into physical assets, like factories, trucks, or data centers, just to run and grow.",
        analogy: [
          "Think of a software app vs. an airline",
          "An airline has to keep buying expensive planes to serve more travelers (high capex intensity). A software company can serve new users with far less heavy equipment (low capex intensity).",
        ],
        example:
          "If a business brings in $100 in revenue and spends $20 on equipment, its capex intensity is 20%.",
        terms: [
          { term: "Capex intensity", meaning: "Capital expenditure divided by revenue, shown as a percentage." },
          { term: "Asset-light", meaning: "A business that can grow without constantly buying heavy equipment or buildings." },
        ],
        why: "Tracking capex intensity shows whether growth leaves plenty of cash behind or eats up most of the money coming in.",
      },
      {
        id: "ttm",
        cover: ["Trailing twelve months", "4 quarters", 252],
        question: "What does TTM mean?",
        summary:
          "TTM stands for trailing twelve months. It adds together the company’s last four reported quarters to show one full, up-to-date year of results.",
        analogy: [
          "Think of a rolling 4-season forecast",
          "A ski resort earns almost everything in winter and very little in summer. Adding the last four seasons together gives you a fair full-year picture at any time of year.",
        ],
        example:
          "If a company’s last four quarters of revenue were $20, $25, $30, and $35, its TTM revenue is $110.",
        terms: [
          { term: "Quarter", meaning: "A three-month financial reporting period (Q1, Q2, Q3, or Q4)." },
          { term: "TTM", meaning: "The combined total of the four most recent reported quarters." },
        ],
        why: "TTM smooths out seasonal spikes, like holiday shopping, so you do not have to wait for a company’s annual report to see a full year of performance.",
        check: {
          question: "Which period is used for TTM revenue?",
          options: [
            "The latest four reported quarters",
            "The next four quarters of expected revenue",
          ],
          correct: 0,
          explanation: "“Trailing” always means looking backward at actual results that have already been reported.",
        },
      },
    ],
  },
  {
    id: "valuation",
    title: "Valuation",
    subtitle: "How to tell if a stock’s price tag matches what the business actually earns.",
    cards: [
      {
        id: "valuation",
        cover: ["Valuation basics", "10× vs. 25×", 237],
        question: "What is valuation?",
        summary:
          "Valuation means estimating what a business is worth compared with its price tag. Investors use valuation multiples, like P/E, to compare what they are paying against what the company earns.",
        analogy: [
          "Think of two $50 concert tickets",
          "One ticket gets you front-row seats; the other is in the back row. The price tag is identical ($50), but the value you get for your money is very different.",
        ],
        example:
          "Two stocks both cost $50. Company A earns $5 per share (10× P/E), while Company B earns $2 per share (25× P/E). You pay more per dollar of profit for Company B.",
        terms: [
          { term: "Valuation", meaning: "Judging whether a stock’s price is cheap, fair, or expensive relative to its business results." },
          { term: "Valuation multiple", meaning: "A ratio comparing price to earnings, sales, or operating profit." },
        ],
        why: "A great company can still be a poor investment if you overpay for it. Valuation keeps price and quality in balance.",
      },
      {
        id: "adjusted-pe",
        cover: ["Adjusted TTM P/E", "20×", 294],
        question: "What is adjusted TTM P/E?",
        summary:
          "Adjusted TTM P/E divides the stock price by the last twelve months of adjusted earnings per share, removing unusual one-time gains or costs so you see the company’s normal earning power.",
        analogy: [
          "Think of selling your old car",
          "If you earn $60,000 a year at your job and make an extra $15,000 once by selling your car, your true yearly income is still $60,000, not $75,000.",
        ],
        example:
          "With a $60 share price and $3 in adjusted TTM earnings per share (after removing a one-time gain), the adjusted P/E is 20×.",
        terms: [
          { term: "Adjusted earnings", meaning: "Profit cleaned up to remove rare, one-time items that are unlikely to repeat." },
          { term: "Recurring profit", meaning: "The steady profit a business can reasonably earn year after year." },
        ],
        why: "Removing one-time surprises keeps a rare windfall, or a one-off fine, from distorting how cheap or expensive a stock looks.",
      },
      {
        id: "forward-pe",
        cover: ["Forward P/E", "15×", 211],
        question: "What is forward P/E?",
        summary:
          "Forward P/E compares today’s stock price with what analysts expect the company to earn over the next twelve months, rather than what it earned last year.",
        analogy: [
          "Think of driving with the windshield vs. the rearview mirror",
          "Trailing P/E looks in the rearview mirror at the last year. Forward P/E looks through the windshield at where earnings are expected to go next.",
        ],
        example:
          "If a stock trades at $60 today and is expected to earn $4 per share next year, its forward P/E is 15× ($60 ÷ $4).",
        terms: [
          { term: "Forward P/E", meaning: "Today’s share price divided by expected future earnings per share." },
          { term: "Estimate", meaning: "An analyst’s forecast of future sales or profits. Useful for context, but never guaranteed." },
        ],
        why: "Fast-growing companies can look expensive based on last year’s profit but much more reasonable based on next year’s expected profit.",
      },
      {
        id: "ev-nopat",
        cover: ["EV/NOPAT", "10×", 155],
        question: "What is EV/NOPAT?",
        summary:
          "EV/NOPAT compares the full buyout cost of a business, including its debt and subtracting its cash, against the after-tax profit made by its core operations.",
        analogy: [
          "Think of buying a house with a mortgage",
          "If a house sells for $400k, comes with a $150k mortgage you must take on, and has $50k cash sitting in a safe inside, your true cost is $500k. Enterprise value works the same way.",
        ],
        example:
          "A company with $500 million in enterprise value and $50 million in NOPAT trades at an EV/NOPAT of 10×.",
        terms: [
          { term: "Enterprise value (EV)", meaning: "Market cap plus debt minus cash, representing the true price to buy the whole business." },
          { term: "NOPAT", meaning: "Net operating profit after taxes, which is the after-tax profit from core operations alone." },
        ],
        why: "Unlike P/E, EV/NOPAT accounts for debt and cash, making it fairer when comparing a debt-free company with a heavily borrowed one.",
      },
      {
        id: "intrisal-valuation",
        cover: ["Historical valuation", "−20%", 324],
        question: "How does Intrisal compare valuations?",
        summary:
          "Intrisal compares a company’s current EV/NOPAT and adjusted P/E against its own historical median (the middle value from its own past) to see if it is trading on sale or at a premium.",
        analogy: [
          "Think of a hotel room’s usual price",
          "Knowing a hotel usually charges $200 a night makes a $160 rate immediately recognizable as 20% below its normal price.",
        ],
        example:
          "If a stock’s adjusted P/E is 16× today and its historical median is 20×, it is trading 20% below its usual valuation.",
        terms: [
          { term: "Median", meaning: "The exact middle value when a list of numbers is sorted from lowest to highest." },
          { term: "Fair Value", meaning: "Intrisal’s label when the combined valuation gap sits within −10% to +10% of history." },
        ],
        why: "Different industries trade at different normal multiples. Comparing a company to its own track record keeps the comparison apples-to-apples.",
        more: "Intrisal weights the EV/NOPAT gap at 70% and the adjusted P/E gap at 30%. A combined gap between −10% and +10% (inclusive) is labeled Fair Value.",
      },
      {
        id: "multiple-compression",
        cover: ["Multiple compression", "20× → 15×", 15],
        question: "What is multiple compression?",
        summary:
          "Multiple compression happens when investors become willing to pay fewer dollars for each dollar of a company’s earnings, pulling the stock price down even if profits stay steady.",
        analogy: [
          "Think of a popular sneaker cooling off",
          "The shoe is the exact same quality as last month, but buyers are no longer willing to pay twice the retail price, so the resale price drops.",
        ],
        example:
          "If a company still earns $5 per share, but its P/E drops from 20× to 15×, the share price falls from $100 ($5 × 20) to $75 ($5 × 15).",
        terms: [
          { term: "Multiple compression", meaning: "When a stock’s valuation ratio shrinks because investors pay less per dollar of profit." },
          { term: "Sentiment", meaning: "How optimistic or cautious investors feel about a stock or the market." },
        ],
        why: "It explains why a stock can fall even when the company reports solid earnings, and why starting at a sensible price matters.",
        check: {
          question: "With earnings unchanged, what happens when the P/E falls?",
          options: [
            "The implied share price rises",
            "The implied share price falls",
          ],
          correct: 1,
          explanation: "Share price equals earnings per share multiplied by the P/E ratio, so a lower P/E pulls the price down.",
        },
      },
    ],
  },
  {
    id: "graph",
    title: "Reading the Graph",
    subtitle: "How to read price charts, trend lines, ranges, and Intrisal’s signal with confidence.",
    cards: [
      {
        id: "closing-price",
        cover: ["Closing price", "$50", 43],
        question: "What is the closing price?",
        summary:
          "The closing price is the final price a stock trades at when the regular stock market session ends for the day (4:00 PM Eastern time in the U.S.).",
        analogy: [
          "Think of the final scoreboard",
          "A basketball game swings back and forth all afternoon, but the final score when the buzzer sounds is the official number recorded in the standings.",
        ],
        example:
          "If a stock starts at $48 in the morning, briefly hits $51 at lunch, and finishes at $50 at 4:00 PM, its official closing price is $50.",
        terms: [
          { term: "Closing price", meaning: "The last regular-session price of the trading day." },
          { term: "Trading session", meaning: "The regular market hours when stocks are actively bought and sold." },
        ],
        why: "Using closing prices gives every day on a chart a clean, consistent finish line for tracking trends.",
      },
      {
        id: "moving-averages",
        cover: ["Moving averages", "50 / 200", 178],
        question: "What are the 50-day and 200-day moving averages?",
        summary:
          "A moving average smooths out daily price zigzags by averaging recent closing prices. The 50-day average reacts quickly to recent shifts, while the 200-day average shows the slower, big-picture trend.",
        analogy: [
          "Think of weekly weather vs. seasonal climate",
          "The 50-day line is like the average temperature over the past few weeks, since it notices warm spells quickly. The 200-day line is like the whole season’s trend, slow and steady.",
        ],
        example:
          "If the past 50 closing prices average $100, today’s 50-day moving average is $100. Tomorrow, the newest close enters and the oldest one drops off.",
        terms: [
          { term: "SMA", meaning: "Simple moving average, which is the average of a stock’s closing prices over a set number of trading days." },
          { term: "Trend", meaning: "The general direction a stock’s price has been moving over time." },
        ],
        why: "Moving averages cut through daily noise so you can quickly spot whether a stock is climbing, flat, or sliding.",
        check: {
          question: "Which average usually responds faster to a price change?",
          options: ["The 50-day average", "The 200-day average"],
          correct: 0,
          explanation: "Because the 50-day window has fewer days, each new closing price carries more weight and shifts the line faster.",
        },
      },
      {
        id: "timeframes",
        cover: ["Chart timeframes", "3M · 1Y", 237],
        question: "How does a timeframe change the graph?",
        summary:
          "A timeframe controls how far back the chart zooms, such as 3 months, 1 year, or 5 years, and updates the percentage return to match that exact window.",
        analogy: [
          "Think of zooming in and out on a map",
          "Zoomed in, one curved road looks steep. Zoomed out, you see whether the whole trip is heading uphill or downhill.",
        ],
        example:
          "A stock can show +12% over the past 3 months during a rebound while still being −14% over the past 1 year after an earlier drop.",
        terms: [
          { term: "Timeframe", meaning: "The length of price history shown on the chart (such as 3M, 1Y, or 5Y)." },
          { term: "Zoom bias", meaning: "Getting the wrong impression by only looking at one narrow stretch of time." },
        ],
        why: "Checking both a short and a long timeframe prevents you from mistaking a brief bounce for a long-term uptrend, or a tiny dip for a crash.",
      },
      {
        id: "week-range",
        cover: ["52-week range", "$80–$120", 117],
        question: "What is the 52-week range?",
        summary:
          "The 52-week range shows the lowest and highest prices a stock has reached over the past year, along with a marker showing where today’s price sits between them.",
        analogy: [
          "Think of a thermometer’s yearly low and high",
          "Knowing a city’s temperature ranged from 40°F to 90°F this year immediately tells you that 65°F is right in the middle.",
        ],
        example:
          "With a 52-week low of $80 and a high of $120, a current price of $100 sits exactly halfway across the range.",
        terms: [
          { term: "52-week high", meaning: "The highest price the stock traded at over the past year." },
          { term: "52-week low", meaning: "The lowest price the stock traded at over the past year." },
        ],
        why: "It gives quick context for where a stock stands today, though remember that a price near its high can still climb higher, and a price near its low can still fall further.",
      },
      {
        id: "intrisal-signal",
        cover: ["Intrisal’s signal", "Buy · Hold", 282],
        question: "How does Intrisal’s signal work?",
        summary:
          "Intrisal’s signal blends three checks (price trend against moving averages, revenue growth, and valuation) into one simple summary label so you know where to look closer.",
        analogy: [
          "Think of a pre-flight checklist",
          "Instead of relying on a single gauge, a pilot checks speed, altitude, and fuel together. Intrisal checks trend, growth, and price value together.",
        ],
        example:
          "When trend, revenue growth, and valuation data are all available, Intrisal combines all three. If valuation inputs are missing, it still evaluates the moving averages and revenue growth.",
        terms: [
          { term: "Signal", meaning: "A quick summary badge built from Intrisal’s trend, growth, and valuation rules." },
          { term: "Inputs", meaning: "The underlying chart, fundamental, and valuation numbers behind a signal." },
        ],
        why: "Treat the signal as a clear starting point, then check the graph, fundamentals, and valuation tabs to see the full story behind it.",
      },
    ],
  },
];
