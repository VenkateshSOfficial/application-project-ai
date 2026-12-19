import { useId } from 'react';
import { Link, useNavigate } from 'react-router';
import { BRAND_NAME, LOGO_PATH } from '@shop/shared';
import { useAuth } from '../state/AuthContext';
import { useCart } from '../state/CartContext';
import styles from '../styles/Header.module.css';

export function Header() {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();
  const searchId = useId();

  const onLogout = async () => {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  return (
    <header className={styles.header}>
      <Link to="/" className={styles.brand}>
        <img src={LOGO_PATH} alt={BRAND_NAME} width={40} height={40} />
        <span>{BRAND_NAME}</span>
      </Link>
      {/* Display only (FR-014, DR-019): labelled, not inside a form, so Enter never submits or reloads. */}
      <div role="search" className={styles.search}>
        <label htmlFor={searchId} className={styles.visuallyHidden}>
          Search products
        </label>
        <input id={searchId} type="search" placeholder="Search products" autoComplete="off" />
      </div>
      <nav className={styles.actions} aria-label="Account">
        <span className={styles.hello}>Hello, {user?.firstName ?? 'Guest'}</span>
        <Link to="/cart" className={styles.cart} aria-label={`Cart, ${cart.totalQuantity} items`}>
          <span aria-hidden="true">Cart</span>
          <span className={styles.count} data-testid="cart-count">
            {cart.totalQuantity}
          </span>
        </Link>
        <button type="button" className={styles.logout} onClick={onLogout}>
          Logout
        </button>
      </nav>
    </header>
  );
}
