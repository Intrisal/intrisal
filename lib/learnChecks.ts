import type { LearnCheck, LearnLesson, LearnLessonId } from "./learnDecks";

function check(question: string, options: LearnCheck["options"], correct: 0 | 1, explanation: string): LearnCheck {
  return { question, options, correct, explanation };
}

const checks: Partial<Record<LearnLessonId, LearnCheck>> = {
  stock: check("You own 3 of a company’s 100 equal shares. What do you own?", ["3% of the business", "3% of its annual sales"], 0, "Shares represent ownership. Three out of 100 is 3%."),
  index: check("An index rises while one member falls. Is that possible?", ["No, every stock must rise", "Yes, other stocks can offset it"], 1, "An index combines the movements of its members according to their weights."),
  sp500: check("Which group does the S&P 500 track?", ["Large US companies", "Every publicly traded company worldwide"], 0, "The index tracks about 500 leading US companies."),
  "market-cap": check("A company has 2 million shares priced at $15 each. What is its market cap?", ["$15 million", "$30 million"], 1, "Multiply the share price by the shares outstanding."),
  etf: check("What do you buy when you purchase one share of a broad stock ETF?", ["A share of a fund holding many stocks", "One whole share of every company"], 0, "The fund owns the investments. Your share gives you exposure to that basket."),
  return: check("You invest $200 and finish with $220, with no other cash flows. What is your return?", ["20%", "10%"], 1, "Divide the $20 gain by the $200 you started with."),
  diversification: check("Which portfolio spreads company and industry risk more widely?", ["Ten airlines", "Ten companies in different industries"], 1, "Companies across industries can react differently to the same event. Market risk still exists."),
  pe: check("A share costs $60 and annual earnings per share are $3. What is the P/E?", ["20×", "5×"], 0, "Divide $60 by $3 of earnings per share."),
  revenue: check("A shop sells $800 of goods and spends $500. How much revenue did it earn?", ["$800", "$300"], 0, "Revenue measures sales before expenses. The $300 is what remains after those costs."),
  income: check("Which figure generally includes interest expense and income tax?", ["Operating income", "Net income"], 1, "Net income includes costs that come after operating income."),
  "profit-margin": check("A business earns $12 in net income on $80 of sales. Its net margin is…", ["12%", "15%"], 1, "Net income divided by revenue gives 12 ÷ 80, or 15%."),
  "diluted-eps": check("Earnings stay flat while the diluted share count increases. What happens to positive EPS?", ["It falls", "It rises"], 0, "The same profit is divided across more shares."),
  fcf: check("Operating cash flow is $90 and capital spending is $35. How much free cash flow remains?", ["$125", "$55"], 1, "Subtract capital spending from operating cash flow."),
  "capex-intensity": check("A business spends $20 on equipment for every $100 in sales. What is its capex intensity?", ["20%", "80%"], 0, "Divide capital expenditures by revenue."),
  valuation: check("Is a $10 share always cheaper relative to earnings than a $100 share?", ["Yes", "No"], 1, "You need each company’s earnings per share to compare those prices relative to earnings."),
  "adjusted-pe": check("A one-time charge is excluded from adjusted earnings. If earnings rise and price stays flat, what happens to a positive P/E?", ["It falls", "It rises"], 0, "A larger positive earnings denominator lowers the multiple."),
  "forward-pe": check("Which earnings figure does forward P/E use?", ["Expected future earnings", "Last year’s reported earnings"], 0, "Forward P/E uses estimates, which can change."),
  "ev-nopat": check("What does NOPAT measure?", ["Cash left after dividends", "Operating profit after tax"], 1, "NOPAT estimates after-tax operating earnings before financing costs."),
  "intrisal-valuation": check("A company trades at 16× compared with its own 20× median. How far below the median is it?", ["20%", "25%"], 0, "The difference is 4×. Dividing by the 20× median gives 20%."),
  "closing-price": check("A share peaks at $55 and ends regular trading at $52. Which number is the close?", ["$55", "$52"], 1, "The close reflects the end of the regular session."),
  timeframes: check("Which view gives more context for a multi-year trend?", ["One month", "Five years"], 1, "A longer window shows how the latest move fits into earlier market cycles."),
  "week-range": check("A stock trades at $90 in a 52-week range of $60–$100. What can you conclude?", ["It is closer to the high", "It must be overvalued"], 0, "It is $10 below the high and $30 above the low. The range alone cannot establish value."),
  "intrisal-signal": check("What does a Strong Buy signal tell you?", ["A gain is guaranteed", "The stock met Intrisal’s rules"], 1, "The signal summarizes available data. Future returns are uncertain."),
};

export function lessonCheck(lesson: LearnLesson) {
  const result = lesson.check ?? checks[lesson.id];
  if (!result) throw new Error("Missing Learn check for " + lesson.id);
  return result;
}
