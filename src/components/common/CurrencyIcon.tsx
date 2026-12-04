import React from "react";
import { IndianRupee, type LucideProps } from "lucide-react";

export const CURRENCY_SYMBOL = "₹";

/**
 * Shared currency icon component used across all screens instead of DollarSign.
 */
export const CurrencyIcon: React.FC<LucideProps> = (props) => {
  return <IndianRupee {...props} />;
};

export default CurrencyIcon;
