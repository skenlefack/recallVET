import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import useConfirm from '../../hooks/useConfirm';

function Harness() {
  const { confirm, alert, dialog } = useConfirm();
  const [result, setResult] = useState('none');
  return (
    <div>
      {dialog}
      <button onClick={async () => setResult(String(await confirm({ message: 'Supprimer ?', confirmLabel: 'Oui' })))}>ask</button>
      <button onClick={async () => { await alert('Erreur réseau'); setResult('alert-closed'); }}>warn</button>
      <span data-testid="result">{result}</span>
    </div>
  );
}

describe('useConfirm', () => {
  it('resolves true when confirmed', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('ask'));
    expect(await screen.findByText('Supprimer ?')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Oui'));
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('true'));
  });

  it('resolves false when cancelled', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('ask'));
    await screen.findByText('Supprimer ?');
    fireEvent.click(screen.getByText('Annuler'));
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('false'));
  });

  it('alert resolves once closed', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('warn'));
    expect(await screen.findByText('Erreur réseau')).toBeInTheDocument();
    fireEvent.click(screen.getByText('OK'));
    await waitFor(() => expect(screen.getByTestId('result')).toHaveTextContent('alert-closed'));
  });
});
