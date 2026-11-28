import { Suspense } from 'react';
import { lazyRetry } from './lib/network';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppErrorBoundary from './components/AppErrorBoundary';
import BootScreen from './components/BootScreen';
import { useAuth } from './context/AuthContext';
import './store/api/featuredProductApi';
import './store/api/siteSettingsApi';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
const Dashboard = lazyRetry(() => import('./pages/Dashboard'));
const UsersPage = lazyRetry(() => import('./pages/UsersPage'));
const ClientsPage = lazyRetry(() => import('./pages/ClientsPage'));
const CoClientsPage = lazyRetry(() => import('./pages/CoClientsPage'));
const CategoriesPage = lazyRetry(() => import('./pages/CategoriesPage'));
const ProductsPage = lazyRetry(() => import('./pages/ProductsPage'));
const CommandsPage = lazyRetry(() => import('./pages/CommandsPage'));
const HorairesPage = lazyRetry(() => import('./pages/HorairesPage'));
const ClientFeedbacksPage = lazyRetry(() => import('./pages/ClientFeedbacksPage'));
const NewsletterPage = lazyRetry(() => import('./pages/NewsletterPage'));
const FeaturedProductsPage = lazyRetry(() => import('./pages/FeaturedProductsPage'));
const SiteSettingsPage = lazyRetry(() => import('./pages/SiteSettingsPage'));
const QrScannerPage = lazyRetry(() => import('./pages/QrScannerPage'));
const NouveauDepotPage = lazyRetry(() => import('./pages/NouveauDepotPage'));
const DepotContractPage = lazyRetry(() => import('./pages/DepotContractPage'));

const PublicRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, bootstrapping } = useAuth();
  if (bootstrapping) return <BootScreen />;
  return isAuthenticated ? <Navigate to="/" replace /> : <>{children}</>;
};

function App() {
  const { pathname } = useLocation();
  return (
    <Routes>
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <Layout>
              {/* A page that cannot load (bad network) shows a message inside the layout, not a white screen. */}
              <AppErrorBoundary inline key={pathname}>
              <Suspense fallback={<div className="h-[60vh] animate-pulse rounded-card bg-bd-lilac/50" aria-busy="true" aria-label="Chargement" />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/users" element={<UsersPage />} />
                <Route path="/clients" element={<ClientsPage />} />
                <Route path="/co-clients" element={<CoClientsPage />} />
                <Route path="/categories" element={<CategoriesPage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/scan" element={<QrScannerPage />} />
                <Route path="/coups-de-coeur" element={<FeaturedProductsPage />} />
                <Route path="/commands" element={<CommandsPage />} />
                {/* Old « Demandes de dépôt » page (removed): old links / notifications land on the déposants. */}
                <Route path="/deposit-requests" element={<Navigate to="/depots/nouveau" replace />} />
                <Route path="/depots/nouveau" element={<NouveauDepotPage />} />
                <Route path="/depots/:id" element={<DepotContractPage />} />
                <Route path="/depots/:id/articles" element={<DepotContractPage mode="add" />} />
                <Route path="/horaires" element={<HorairesPage />} />
                <Route path="/avis-clients" element={<ClientFeedbacksPage />} />
                <Route path="/youtube" element={<SiteSettingsPage />} />
                <Route path="/newsletter" element={<NewsletterPage />} />
              </Routes>
              </Suspense>
              </AppErrorBoundary>
            </Layout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default App;
