import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TagInput from '../../components/TagInput';

describe('TagInput', () => {
  it('adds an entry on Enter or comma and removes it with ×', () => {
    const onChange = vi.fn();
    const { rerender } = render(<TagInput value={['NFS']} onChange={onChange} placeholder="analyse" />);
    const input = screen.getByPlaceholderText('analyse');

    fireEvent.change(input, { target: { value: 'Biochimie' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['NFS', 'Biochimie']);

    fireEvent.change(input, { target: { value: 'Coproscopie,' } });
    expect(onChange).toHaveBeenLastCalledWith(['NFS', 'Coproscopie']);

    fireEvent.click(screen.getByLabelText('× NFS'));
    expect(onChange).toHaveBeenLastCalledWith([]);

    rerender(<TagInput value={['NFS']} onChange={onChange} disabled />);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
