import { Navigate, Outlet, Route, Routes } from 'react-router';
import { Header } from './components/Header';
import { CartPage } from './pages/CartPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { CartProvider } from './state/CartContext';

function Layout() {
  return (
    <>
      <Header />
      <Outlet />
    </>
  );
}

/** Routes: /login, /signup, / and /cart (protected). Any other path goes to / (FR-001). */
export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/cart" element={<CartPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <CartProvider>
      <AppRouter />
    </CartProvider>
  );
}
