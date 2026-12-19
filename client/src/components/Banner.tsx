import { BANNER_PATH, BRAND_NAME } from '@shop/shared';
import styles from '../styles/Header.module.css';

export function Banner() {
  return <img className={styles.banner} src={BANNER_PATH} alt={`${BRAND_NAME} featured offers banner`} />;
}
