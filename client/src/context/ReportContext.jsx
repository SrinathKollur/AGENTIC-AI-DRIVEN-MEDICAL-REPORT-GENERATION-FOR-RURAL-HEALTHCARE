import { createContext, useContext, useState } from "react";

const ReportContext = createContext();

export function ReportProvider({ children }) {
  const [currentReport, setCurrentReport] = useState(null);
  const [lastRequestInput, setLastRequestInput] = useState(null);
  const [demoMode, setDemoMode] = useState(() => localStorage.getItem("rural_med_demo") === "true");

  const updateDemoMode = (val) => {
    setDemoMode(val);
    localStorage.setItem("rural_med_demo", String(val));
  };

  return (
    <ReportContext.Provider
      value={{
        currentReport,
        setCurrentReport,
        lastRequestInput,
        setLastRequestInput,
        demoMode,
        setDemoMode: updateDemoMode,
      }}
    >
      {children}
    </ReportContext.Provider>
  );
}

export function useReport() {
  return useContext(ReportContext);
}
