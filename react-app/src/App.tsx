import { AppProvider, useApp } from "./context/AppContext";
import { Layout } from "./components/Layout";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DebugHud } from "./components/DebugHud";
import { DashboardPage } from "./pages/DashboardPage";
import { TablePage } from "./pages/TablePage";
import { MapPage } from "./pages/MapPage";
import { ComparePage } from "./pages/ComparePage";
import type { TabId } from "./context/AppContext";

function TabPanel({
  id,
  active,
  children,
}: {
  id: TabId;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      id={`tab-${id}`}
      className={`tab-content${active ? " active" : ""}`}
      role="tabpanel"
      aria-labelledby={`btn-tab-${id}`}
      aria-hidden={!active}
      style={{ display: active ? "block" : "none" }}
    >
      {children}
    </div>
  );
}

function Pages() {
  const { activeTab } = useApp();
  return (
    <Layout>
      <TabPanel id="dashboard" active={activeTab === "dashboard"}>
        <DashboardPage />
      </TabPanel>
      <TabPanel id="table" active={activeTab === "table"}>
        <TablePage />
      </TabPanel>
      <TabPanel id="map" active={activeTab === "map"}>
        <MapPage />
      </TabPanel>
      <TabPanel id="compare" active={activeTab === "compare"}>
        <ComparePage />
      </TabPanel>
    </Layout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <Pages />
        <DebugHud />
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;
