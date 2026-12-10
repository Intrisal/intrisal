// Intrisal's sector and industry labels mapped from SEC SIC codes.
// https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list
const groups = {
  "Communication Services": {
    Telecommunications: [4812, 4813, 4822, 4899],
    Broadcasting: [4832, 4833, 4841],
    "Media & Entertainment": [2711, 2721, 2731, 2741, 7812, 7819, 7822, 7841, 7900],
    "Advertising & Marketing": [7311],
  },
  "Consumer Discretionary": {
    "Automobiles & Parts": [5013, 3711, 3714, 3716, 3792, 5500, 5511, 5521, 5531, 7510],
    "Apparel & Footwear": [2300, 2320, 2330, 2340, 2390, 3021, 3100, 3140, 5130, 5600, 5651, 5661],
    "Consumer Retail": [5990, 5200, 5211, 5271, 5331, 5399, 5700, 5712, 5731, 5900, 5940, 5944, 5960, 5961],
    "Homebuilding": [1520, 1531],
    "Household Durables": [3430, 3651, 2510, 3630, 3634],
    "Leisure Products": [3942, 3944, 3949],
    "Hotels, Travel & Leisure": [7000, 7011, 7500, 7948, 7990, 7997, 7999],
    Restaurants: [5810, 5812],
    "Consumer Services": [7200, 7299, 8200, 8351],
  },
  "Consumer Staples": {
    "Food Products": [100, 200, 700, 900, 2000, 2011, 2013, 2015, 2020, 2024, 2030, 2033, 2040, 2050, 2052, 2060, 2070, 2090, 5140],
    Beverages: [2080, 2082, 2084, 2085, 2086, 5180],
    Tobacco: [2100, 2111],
    "Household & Personal Products": [2840, 2842, 2844],
    "Staples Retail": [5411, 5400],
  },
  Energy: {
    "Oil & Gas Producers": [1311, 6792],
    "Oilfield Services": [1381, 1382, 1389, 3533],
    "Refining & Fuels": [2911, 2990, 5171, 5172],
    "Pipelines & Midstream": [4610, 4922, 4923],
    Coal: [1220, 1221],
  },
  Financials: {
    Banks: [6021, 6022, 6029, 6035, 6036, 6099],
    "Consumer Finance": [6141, 6153, 6159, 6162, 6163, 6199, 7320],
    "Capital Markets": [6200, 6211, 6221, 6282, 6799],
    Insurance: [6311, 6321, 6331, 6351, 6361, 6399, 6411],
    "Investment Holdings": [6719, 6770],
  },
  "Health Care": {
    Pharmaceuticals: [2833, 2834, 2835],
    Biotechnology: [2836],
    "Medical Devices": [3841, 3842, 3843, 3844, 3845, 3851],
    "Health Care Services": [6324, 8000, 8011, 8051, 8060, 8062, 8071, 8082, 8090, 8093],
    "Health Care Distribution": [5122, 5047, 5912],
    "Life Sciences Tools": [3826],
  },
  Industrials: {
    "Construction & Engineering": [1540, 1600, 1623, 1700, 1731],
    "Aerospace & Defense": [3480, 3720, 3721, 3724, 3728, 3760, 3812],
    "Industrial Machinery": [3822, 3510, 3523, 3524, 3530, 3531, 3532, 3537, 3540, 3541, 3550, 3559, 3560, 3561, 3562, 3564, 3567, 3569, 3585, 3590, 3823],
    "Electrical Equipment": [3357, 3620, 3621, 3629, 3690],
    "Rail & Ground Transportation": [3743, 4011, 4013, 4100, 4210, 4213],
    "Marine Transportation": [4400, 4412, 4491, 3730],
    Airlines: [4512, 4522],
    "Freight & Logistics": [4513, 4700, 4731],
    "Business Services": [7359, 8700, 5000, 7381, 7389, 7340, 7361, 7363, 8741, 8742, 8744, 8731, 5090, 5070, 5080, 5084],
    "Waste Management": [4953, 4955],
    "Industrial Manufacturing": [3420, 3400, 3440, 3442, 3443, 3451, 3452, 3490, 3990],
  },
  Materials: {
    "Metals & Mining": [1000, 1040, 1090, 1400, 1094, 3312, 3317, 3330, 3331, 3334, 3341, 3350],
    Chemicals: [2851, 2800, 2810, 2821, 2860, 2870, 2890, 5160],
    "Construction Materials": [3200, 3211, 3241, 3272, 3290],
    "Paper, Forest Products & Packaging": [800, 2400, 2421, 2600, 2611, 2621, 2631, 2650, 2670, 3086, 3221, 3411],
  },
  "Real Estate": {
    REITs: [6798],
    "Real Estate Services": [6500, 6510, 6512, 6552, 6531],
  },
  Technology: {
    Software: [7371, 7372],
    "IT Services": [7370, 7373, 7374, 7377],
    "Computing Hardware": [3570, 3571, 3572, 3575, 3577],
    "Networking & Communications Equipment": [3576, 3661, 3663, 3669],
    Semiconductors: [3674],
    "Electronic Components & Instruments": [5065, 3600, 3670, 3672, 3677, 3678, 3679, 3825, 3827, 3829],
  },
  Utilities: {
    "Electric Utilities": [4911, 4931, 4991],
    "Gas Utilities": [4924, 4932],
    "Multi-Utilities": [4900, 4939],
    "Water Utilities": [4941],
  },
};

export const bySic = new Map();
for (const [sector, industries] of Object.entries(groups)) {
  for (const [industry, codes] of Object.entries(industries)) {
    for (const code of codes) {
      if (bySic.has(code)) throw new Error("Duplicate SEC SIC mapping: " + code);
      bySic.set(code, { sector, industry });
    }
  }
}
