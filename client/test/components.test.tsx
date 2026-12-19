import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { CartLine } from '../src/components/CartLine';
import { CategoryBar } from '../src/components/CategoryBar';
import { ErrorBanner } from '../src/components/ErrorBanner';
import { FormField } from '../src/components/FormField';
import { ProductCard } from '../src/components/ProductCard';
import { Toast } from '../src/components/Toast';
import { formatInr } from '../src/lib/formatInr';
import { cartWith, category, product } from './mockApi';

describe('formatInr (FR-017)', () => {
  it('formats paise as INR with the rupee sign and Indian grouping', () => {
    expect(formatInr(1899900)).toBe('₹18,999.00');
    expect(formatInr(12345600)).toBe('₹1,23,456.00');
    expect(formatInr(0)).toBe('₹0.00');
  });
  it('shows Not Found for a non-finite value instead of a blank or NaN', () => {
    expect(formatInr(Number.NaN)).toBe('Not Found');
  });
});

describe('FormField (NFR-007)', () => {
  it('binds the label to the input and links the error message', () => {
    render(<FormField label="Username" error="This field is required" />);
    const input = screen.getByLabelText('Username');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('This field is required');
  });
  it('has no error markup when valid', () => {
    render(<FormField label="Password" type="password" />);
    expect(screen.getByLabelText('Password')).not.toHaveAttribute('aria-invalid');
  });
});

describe('Toast and ErrorBanner (NFR-007, NFR-009)', () => {
  it('Toast is a polite status region and can be dismissed', async () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<Toast message={null} onDismiss={onDismiss} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    rerender(<Toast message="Added to cart" onDismiss={onDismiss} />);
    expect(screen.getByRole('status')).toHaveTextContent('Added to cart');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(onDismiss).toHaveBeenCalled();
  });
  it('ErrorBanner is an alert with a Retry button only when a handler is given', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <ErrorBanner message="Something went wrong. Please try again." onRetry={onRetry} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<ErrorBanner message="x" />);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});

describe('ProductCard (FR-017, NFR-010, AC-026, AC-036, DR-019)', () => {
  it('shows name, rating, INR price, image with alt text and an enabled Add to Cart', () => {
    render(<ProductCard product={product(1)} busy={false} onAdd={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Product 1' })).toBeInTheDocument();
    expect(screen.getByText('4.5')).toBeInTheDocument();
    expect(screen.getByText('₹18,999.00')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Product 1 image' })).toHaveAttribute(
      'src',
      '/images/products/p-1.svg',
    );
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeEnabled();
  });
  it('shows the literal "Not Found" for a null rating', () => {
    render(<ProductCard product={product(2, { rating: null })} busy={false} onAdd={() => {}} />);
    expect(screen.getByText('Not Found')).toBeInTheDocument();
  });
  it('uses the placeholder with "image Not Found" alt text when the image is null', () => {
    render(<ProductCard product={product(3, { imageUrl: null })} busy={false} onAdd={() => {}} />);
    const img = screen.getByRole('img', { name: 'Product 3 (image Not Found)' });
    expect(img).toHaveAttribute('src', '/images/placeholder.svg');
    expect(screen.getByRole('heading', { name: 'Product 3' })).toBeInTheDocument();
  });
  it('falls back to the placeholder once on error, and does not loop if the placeholder also fails', async () => {
    render(<ProductCard product={product(4)} busy={false} onAdd={() => {}} />);
    const img = screen.getByRole('img');
    img.dispatchEvent(new Event('error'));
    expect(await screen.findByRole('img', { name: 'Product 4 (image Not Found)' })).toHaveAttribute(
      'src',
      '/images/placeholder.svg',
    );
    const fallback = screen.getByRole('img');
    for (let i = 0; i < 5; i += 1) fallback.dispatchEvent(new Event('error'));
    expect(screen.getByRole('img')).toHaveAttribute('src', '/images/placeholder.svg');
  });
  it('disables Add to Cart while busy and calls onAdd with the id', async () => {
    const onAdd = vi.fn();
    const { rerender } = render(<ProductCard product={product(5)} busy={false} onAdd={onAdd} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));
    expect(onAdd).toHaveBeenCalledWith(5);
    rerender(<ProductCard product={product(5)} busy onAdd={onAdd} />);
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
  });
});

describe('CategoryBar (FR-015)', () => {
  it('shows All plus the categories, marks the selection and reports clicks', async () => {
    const onSelect = vi.fn();
    render(
      <CategoryBar
        categories={[category(1, 'mobiles', 'Mobiles'), category(2, 'tvs', 'TVs')]}
        selected="tvs"
        onSelect={onSelect}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Categories' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['All', 'Mobiles', 'TVs']);
    expect(screen.getByRole('button', { name: 'TVs' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(onSelect).toHaveBeenCalledWith(undefined);
    await userEvent.click(screen.getByRole('button', { name: 'Mobiles' }));
    expect(onSelect).toHaveBeenCalledWith('mobiles');
  });
  it('works with no categories (All only)', () => {
    render(<CategoryBar categories={[]} selected={undefined} onSelect={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('CartLine (FR-030, AC-029)', () => {
  const line = (q: number) => cartWith([{ id: 7, q }]).items[0]!;
  const renderLine = (q: number, busy = false) => {
    const onSet = vi.fn();
    const onRemove = vi.fn();
    render(
      <MemoryRouter>
        <ul>
          <CartLine item={line(q)} busy={busy} onSetQuantity={onSet} onRemove={onRemove} />
        </ul>
      </MemoryRouter>,
    );
    return { onSet, onRemove };
  };

  it('increments, decrements and removes', async () => {
    const { onSet, onRemove } = renderLine(3);
    await userEvent.click(screen.getByRole('button', { name: /Increase quantity/ }));
    expect(onSet).toHaveBeenLastCalledWith(7, 4);
    await userEvent.click(screen.getByRole('button', { name: /Decrease quantity/ }));
    expect(onSet).toHaveBeenLastCalledWith(7, 2);
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledWith(7);
  });
  it('disables minus at 1 and plus at 99', () => {
    renderLine(1);
    expect(screen.getByRole('button', { name: /Decrease quantity/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Increase quantity/ })).toBeEnabled();
  });
  it('disables plus at 99', () => {
    renderLine(99);
    expect(screen.getByRole('button', { name: /Increase quantity/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Decrease quantity/ })).toBeEnabled();
  });
  it('disables every control while a request is in flight', () => {
    renderLine(5, true);
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled();
  });
  it('uses the placeholder when the image is Not Found', () => {
    renderLine(2);
    expect(screen.getByRole('img', { name: 'Product 7 (image Not Found)' })).toHaveAttribute(
      'src',
      '/images/placeholder.svg',
    );
  });
});
