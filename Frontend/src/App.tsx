import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ProtectedRoute } from './components/ProtectedRoute';
import { EquipmentDetailRoute } from './pages/EquipmentDetailPage';
import { EquipmentListPage } from './pages/EquipmentListPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/equipment" replace />} />
          <Route path="equipment" element={<EquipmentListPage />} />
          <Route path="equipment/:id" element={<EquipmentDetailRoute />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
