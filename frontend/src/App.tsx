import { Routes, Route, Navigate } from "react-router-dom"
import AppLayout from "@/layouts/AppLayout"
import OverviewPage from "@/pages/OverviewPage"
import CalendarPage from "@/pages/CalendarPage"
import AnalyticsPage from "@/pages/AnalyticsPage"
import FeaturesPage from "@/pages/FeaturesPage"
import RepositoriesPage from "@/pages/RepositoriesPage"
import CommitsPage from "@/pages/CommitsPage"
import ReportsPage from "@/pages/ReportsPage"
import SettingsPage from "@/pages/SettingsPage"

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="features" element={<FeaturesPage />} />
        <Route path="repositories" element={<RepositoriesPage />} />
        <Route path="commits" element={<CommitsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<Navigate to="/settings/connections" replace />} />
        <Route path="settings/:section" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
