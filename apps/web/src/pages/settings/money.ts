/** "US$8.20". */
export const usd = (amount: number): string =>
  `US$${amount.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
