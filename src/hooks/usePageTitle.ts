import { useEffect } from "react";
import { useAccountAlerts } from "../components/accounts/AccountAlerts";

const usePageTitle = (title: string) => {
  // The tab shows how many accounts are disconnected, so it is visible even
  // while working in another tab.
  const broken = useAccountAlerts().broken.length;
  useEffect(() => {
    const base = title ? `${title} | KidStore` : "KidStore";
    document.title = broken ? `(⚠ ${broken}) ${base}` : base;
    return () => { document.title = "KidStore"; };
  }, [title, broken]);
};

export default usePageTitle;