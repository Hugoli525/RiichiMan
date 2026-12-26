import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('opens the fourth navigation item and shows yaku under their closed-hand value', () => {
  render(<App />);
  const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
  const yakuLink = within(navigation).getByRole('link', { name: 'Yaku' });
  expect(navigation.children[3]).toBe(yakuLink);
  fireEvent.click(yakuLink);

  expect(screen.getByRole('heading', { name: 'Yaku', level: 1 })).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  expect(main.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
    '1 han', '2 han', '3 han', '6 han', 'Yakuman',
  ]);
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(42);
  const sixHan = screen.getByRole('region', { name: '6 han' });
  expect(within(sixHan).getByRole('heading', { name: 'Full Flush Chinitsu' })).toBeInTheDocument();
  expect(within(sixHan).getByText('5 han when open')).toBeInTheDocument();
  expect(within(sixHan).getAllByRole('img')).toHaveLength(14);
  expect(screen.queryByRole('heading', { name: /Renhou|Blessing of Man/i })).not.toBeInTheDocument();
});

it('highlights the han section reached while scrolling in either direction', async () => {
  window.history.replaceState(null, '', '/yaku');
  render(<App />);
  const hanNavigation = screen.getByRole('navigation', { name: 'Yaku by han' });
  const headings = screen.getAllByRole('heading', { level: 2 });
  let scrollOffset = 0;
  headings.forEach((heading, index) => {
    vi.spyOn(heading, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 180 + index * 500 - scrollOffset, 200, 28));
  });

  for (const [offset, label] of [[200, '1 han'], [700, '2 han'], [2_200, 'Yakuman'], [700, '2 han']] as const) {
    scrollOffset = offset;
    fireEvent.scroll(window);
    await waitFor(() => {
      const current = within(hanNavigation).getByRole('link', { current: 'location' });
      expect(current).toHaveAccessibleName(label);
    });
  }
});

describe('tile builder interface', () => {
  it('renders all 37 local tile faces from the bundled image set', () => {
    render(<App />);
    const tileImages = Array.from(document.querySelectorAll('.palette-tile img')) as HTMLImageElement[];
    expect(tileImages).toHaveLength(37);
    expect(tileImages.map((image) => image.getAttribute('src'))).toEqual(
      expect.arrayContaining(['/tiles/Man5-Dora.svg', '/tiles/Pin5-Dora.svg', '/tiles/Sou5-Dora.svg']),
    );
  });

  it('adds tiles by tap, reports count, enforces four copies, removes, and clears', () => {
    render(<App />);
    const redFive = screen.getByRole('button', { name: 'Add Red 5 Man to the hand area. Drag to place.' });
    const regularFive = screen.getByRole('button', { name: 'Add 5 Man to the hand area. Drag to place.' });

    fireEvent.click(redFive);
    fireEvent.click(regularFive);
    fireEvent.click(regularFive);
    fireEvent.click(regularFive);
    expect(document.querySelector('.hand-count strong')).toHaveTextContent(/^4 \/ 14$/);
    fireEvent.click(regularFive);
    expect(screen.getByRole('status')).toHaveTextContent(
      'You can use up to four copies of each tile across the hand, melds, and indicators.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove Red 5 Man from concealed hand' }));
    expect(document.querySelector('.hand-count strong')).toHaveTextContent(/^3 \/ 14$/);
    fireEvent.click(screen.getByRole('button', { name: /Clear hand/ }));
    expect(document.querySelector('.hand-count strong')).toHaveTextContent(/^0 \/ 14$/);
  });

  it('remembers Auto order and keeps the Concealed hand in Tile wall order while checked', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
    const calculator = render(<App />);
    const autoOrder = screen.getByRole('checkbox', { name: 'Auto order' });
    const add = (name: string) =>
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }));
    const concealed = () => within(screen.getByRole('list', { name: 'Concealed tiles' }))
      .getAllByRole('button', { name: /^Remove .+ from concealed hand$/ })
      .map((tile) => tile.getAttribute('aria-label')?.replace(/^Remove | from concealed hand$/g, ''));

    expect(autoOrder).not.toBeChecked();
    for (const tile of ['White dragon', 'Red 5 Man', 'South wind', '5 Man']) add(tile);
    expect(concealed()).toEqual(['White dragon', 'Red 5 Man', 'South wind', '5 Man']);

    fireEvent.click(autoOrder);
    expect(concealed()).toEqual(['5 Man', 'Red 5 Man', 'South wind', 'White dragon']);
    add('4 Pin');
    expect(concealed()).toEqual(['5 Man', 'Red 5 Man', '4 Pin', 'South wind', 'White dragon']);

    calculator.unmount();
    render(<App />);
    const restored = screen.getByRole('checkbox', { name: 'Auto order' });
    expect(restored).toBeChecked();
    fireEvent.click(restored);
    add('East wind');
    add('1 Man');
    expect(concealed()).toEqual(['East wind', '1 Man']);
  });

  it('keeps meld groups separate and fills the selected chi using the shared wall', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Add meld/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the selected meld. Drag to place.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 Man to the selected meld. Drag to place.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 3 Man to the selected meld. Drag to place.' }));
    expect(screen.getByRole('heading', { name: 'Melds' })).toBeInTheDocument();
    expect(document.querySelectorAll('.meld-slot.filled')).toHaveLength(3);
    expect(document.querySelector('.hand-count strong')).toHaveTextContent(/^0 \/ 11$/);
  });

  it('offers ankan and displays a completed red-five ankan with two concealed backs', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('New meld type'), { target: { value: 'ankan' } });
    fireEvent.click(screen.getByRole('button', { name: /Add meld/ }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Red 5 Man to the selected meld. Drag to place.' }),
    );
    expect(document.querySelector('.meld-slot.filled img')).toHaveAttribute('src', '/tiles/Man5-Dora.svg');
    const normalFive = screen.getByRole('button', { name: 'Add 5 Man to the selected meld. Drag to place.' });
    fireEvent.click(normalFive);
    fireEvent.click(normalFive);
    fireEvent.click(normalFive);

    expect(screen.getByRole('heading', { name: 'Meld 1' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Meld 1 type' })).toHaveValue('ankan');
    const tiles = within(screen.getByLabelText('Ankan tiles')).getAllByRole('button');
    const surfaces = tiles.map((tile) =>
      tile.querySelector('.tile-back') ? 'tile back' : tile.querySelector('img')?.getAttribute('src'),
    );
    expect(surfaces).toEqual(['tile back', '/tiles/Man5-Dora.svg', '/tiles/Man5.svg', 'tile back']);
  });

  it('keeps invalid Ankan tiles face-up and retains an extra tile after changing meld type', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('New meld type'), { target: { value: 'ankan' } });
    fireEvent.click(screen.getByRole('button', { name: /Add meld/ }));
    for (const name of ['1 Man', '1 Man', '1 Man', '2 Man']) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the selected meld. Drag to place.` }));
    }
    expect(screen.getByText('Ankan must contain identical tiles.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove concealed .* from meld$/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Meld 1 type'), { target: { value: 'pon' } });
    expect(screen.getByText('This meld has one extra tile.')).toBeInTheDocument();
    expect(document.querySelectorAll('.meld-slot.filled')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Remove 2 Man from meld' }));
    expect(screen.queryByText('This meld has one extra tile.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit tiles' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the selected meld. Drag to place.' }));
    expect(document.querySelectorAll('.meld-slot.filled')).toHaveLength(3);

    fireEvent.change(screen.getByLabelText('Meld 1 type'), { target: { value: 'ankan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the selected meld. Drag to place.' }));
    expect(screen.getAllByRole('button', { name: /^Remove concealed .* from meld$/ })).toHaveLength(2);
  });

  it('lists each concealed tile face once and defaults to the last concealed tile', () => {
    render(<App />);
    const winningTile = screen.getByRole('combobox', { name: 'Winning tile' });
    for (const name of ['5 Pin', 'Red 5 Pin', '5 Pin', 'East wind']) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }));
    }

    expect(within(winningTile).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Use last concealed tile',
      '5 Pin',
      'Red 5 Pin',
      'East wind',
    ]);
    expect(winningTile).toHaveDisplayValue('Use last concealed tile');
  });

  it('scores the selected tile face and keeps it selected while a copy remains concealed', () => {
    render(<App />);
    const addTile = (name: string) =>
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }));
    for (const name of [
      '3 Pin', '5 Pin', '2 Man', '3 Man', '4 Man', '2 Sou', '3 Sou',
      '4 Sou', '6 Sou', '7 Sou', '8 Sou', '5 Pin', '5 Pin', '4 Pin',
    ]) {
      addTile(name);
    }

    const winningTile = screen.getByRole('combobox', { name: 'Winning tile' });
    const confirmHand = screen.getByRole('button', { name: /Confirm Hand/ });
    fireEvent.click(confirmHand);
    expect(screen.getByText(`${(1300).toLocaleString()} points`)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Hand confirmed: legal win.');

    const fivePin = within(winningTile).getByRole<HTMLOptionElement>('option', { name: '5 Pin' });
    fireEvent.change(winningTile, { target: { value: fivePin.value } });
    expect(screen.getByRole('status')).not.toHaveTextContent('Hand confirmed: legal win.');
    fireEvent.click(confirmHand);
    expect(screen.getByText(`${(2000).toLocaleString()} points`)).toBeInTheDocument();

    const removeFivePin = () => screen.getAllByRole('button', { name: 'Remove 5 Pin from concealed hand' });
    fireEvent.click(removeFivePin()[0]!);
    expect(winningTile).toHaveDisplayValue('5 Pin');
    for (const copy of removeFivePin()) fireEvent.click(copy);
    expect(winningTile).toHaveDisplayValue('Use last concealed tile');
    addTile('5 Pin');
    expect(winningTile).toHaveDisplayValue('Use last concealed tile');
  });

  it('does not show a confirmed result until Confirm Hand is pressed', () => {
    render(<App />);
    const scoringInputs = screen.getByRole('region', { name: 'Scoring inputs' });
    expect(within(scoringInputs).queryByText('Results appear after you confirm.')).not.toBeInTheDocument();
    expect(screen.queryByText('Hand needs attention')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Hand/ }));
    expect(screen.getByText('Hand needs attention')).toBeInTheDocument();
  });

  it('reveals indicator tiles immediately and clears the ura dora row when riichi is deselected', () => {
    render(<App />);
    const dora = within(screen.getByRole('group', { name: 'Dora indicators' }));
    expect(dora.getAllByRole('listitem')).toHaveLength(5);
    const doraSelect = dora.getByRole('combobox');
    fireEvent.change(doraSelect, { target: { value: 'p1' } });
    fireEvent.change(doraSelect, { target: { value: 'p1' } });
    expect(dora.getAllByRole('button', { name: /Remove 1 Pin/ })).toHaveLength(2);
    fireEvent.click(dora.getByRole('button', { name: 'Remove 1 Pin (indicator 1)' }));
    expect(dora.getByRole('button', { name: 'Remove 1 Pin (indicator 1)' })).toBeInTheDocument();
    expect(dora.queryByRole('button', { name: 'Remove 1 Pin (indicator 2)' })).not.toBeInTheDocument();
    expect(dora.getAllByRole('listitem')).toHaveLength(5);

    const riichi = screen.getByRole('combobox', { name: 'Riichi' });
    fireEvent.change(riichi, { target: { value: 'riichi' } });
    const ura = within(screen.getByRole('group', { name: 'Ura dora indicators' }));
    expect(ura.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.change(ura.getByRole('combobox'), { target: { value: 's8' } });
    fireEvent.change(riichi, { target: { value: 'double-riichi' } });
    expect(ura.getByRole('button', { name: 'Remove 8 Sou (indicator 1)' })).toBeInTheDocument();
    fireEvent.change(riichi, { target: { value: 'none' } });
    expect(screen.queryByRole('group', { name: 'Ura dora indicators' })).not.toBeInTheDocument();
    fireEvent.change(riichi, { target: { value: 'riichi' } });
    const reopened = within(screen.getByRole('group', { name: 'Ura dora indicators' }));
    expect(reopened.getAllByRole('listitem')).toHaveLength(5);
    expect(reopened.queryByRole('button')).not.toBeInTheDocument();
    expect(dora.getByRole('button', { name: 'Remove 1 Pin (indicator 1)' })).toBeInTheDocument();
  });

  it('shares the four-copy limit between hand tiles, melds, and both indicator rows', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Red 5 Man to the hand area. Drag to place.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add meld' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 5 Man to the selected meld. Drag to place.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select concealed hand' }));

    const dora = within(screen.getByRole('group', { name: 'Dora indicators' }));
    const doraSelect = dora.getByRole('combobox');
    const riichi = screen.getByRole('combobox', { name: 'Riichi' });
    fireEvent.change(doraSelect, { target: { value: 'm5' } });
    fireEvent.change(riichi, { target: { value: 'riichi' } });
    const ura = within(screen.getByRole('group', { name: 'Ura dora indicators' }));
    fireEvent.change(ura.getByRole('combobox'), { target: { value: 'm5' } });
    expect(ura.getByRole('button', { name: 'Remove 5 Man (indicator 1)' })).toBeInTheDocument();

    fireEvent.change(doraSelect, { target: { value: 'm5' } });
    expect(dora.getByRole('status')).toHaveTextContent(/all four copies of 5 Man/i);
    expect(dora.getAllByRole('button', { name: /Remove 5 Man/ })).toHaveLength(1);

    const addToHand = screen.getByRole('button', { name: 'Add 5 Man to the hand area. Drag to place.' });
    fireEvent.click(addToHand);
    expect(within(screen.getByRole('region', { name: 'Choose your tiles' }))
      .getByText('You can use up to four copies of each tile across the hand, melds, and indicators.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Remove 5 Man from concealed hand' })).not.toBeInTheDocument();

    fireEvent.change(riichi, { target: { value: 'none' } });
    fireEvent.click(addToHand);
    expect(screen.getByRole('button', { name: 'Remove 5 Man from concealed hand' })).toBeInTheDocument();
  });

  it('keeps the confirmed result after a rejected add and clears it after a real edit', () => {
    render(<App />);
    const tile = screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' });
    for (let copy = 0; copy < 4; copy++) fireEvent.click(tile);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Hand' }));

    fireEvent.click(tile);
    expect(screen.getByRole('status')).toHaveTextContent('You can use up to four copies');
    expect(screen.getByText('Hand needs attention')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear hand' }));
    expect(screen.queryByText('Hand needs attention')).not.toBeInTheDocument();
  });

  it('shows named yaku conflicts on confirmation and keeps the selections available to correct', () => {
    render(<App />);
    for (const name of [
      '2 Man', '3 Man', '4 Man', '3 Pin', '4 Pin', '5 Pin', '2 Sou', '3 Sou',
      '4 Sou', '6 Sou', '7 Sou', '8 Sou', '7 Pin', '7 Pin',
    ]) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }));
    }
    fireEvent.change(screen.getByRole('combobox', { name: 'Winning method' }), { target: { value: 'tsumo' } });
    const riichi = screen.getByRole('combobox', { name: 'Riichi' });
    fireEvent.change(riichi, { target: { value: 'double-riichi' } });
    const chiihou = screen.getByRole('checkbox', { name: 'Blessing of Earth Chiihou' });
    const haitei = screen.getByRole('checkbox', { name: 'Under the Sea Haitei' });
    fireEvent.click(chiihou);
    fireEvent.click(haitei);

    const confirmHand = screen.getByRole('button', { name: /Confirm Hand/ });
    fireEvent.click(confirmHand);
    expect(screen.getByText('Chiihou cannot be combined with Haitei.')).toBeInTheDocument();
    expect(screen.getByText('Chiihou cannot be combined with Double Riichi.')).toBeInTheDocument();
    expect(chiihou).toBeChecked();
    expect(haitei).toBeChecked();
    expect(riichi).toHaveValue('double-riichi');

    fireEvent.click(chiihou);
    fireEvent.click(confirmHand);
    expect(screen.getByText('Legal winning hand')).toBeInTheDocument();
  });

  it('shows both achieved yakuman and the single-yakuman payment on confirmation', () => {
    render(<App />);
    for (const name of [
      'White dragon', 'White dragon', 'White dragon', 'Green dragon', 'Green dragon', 'Green dragon',
      'Red dragon', 'Red dragon', 'Red dragon', 'East wind', 'East wind', 'South wind', 'South wind', 'East wind',
    ]) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }));
    }

    fireEvent.click(screen.getByRole('button', { name: /Confirm Hand/ }));

    const score = within(screen.getByRole('region', { name: 'Legal winning hand' }));
    expect(score.getByText('Daisangen').closest('li')).toHaveTextContent(/Big Three Dragons\s+Daisangen/);
    expect(score.getByText('Tsuuiisou').closest('li')).toHaveTextContent(/All Honours\s+Tsuuiisou/);
    expect(score.getByText('capped at yakuman')).toBeInTheDocument();
    expect(score.getByText(`${(32000).toLocaleString()} points`)).toBeInTheDocument();
  });

  it.each([
    { han: 12, five: '5 Man', riichi: 'none', capped: false },
    { han: 13, five: 'Red 5 Man', riichi: 'none', capped: true },
    { han: 14, five: 'Red 5 Man', riichi: 'riichi', capped: true },
  ])('shows the Sanbaiman payment and correct cap message at $han han', ({ han, five, riichi, capped }) => {
    render(<App />);
    for (const name of [
      '2 Man', '3 Man', '3 Man', '4 Man', '4 Man', '5 Man', five,
      '6 Man', '6 Man', '7 Man', '7 Man', '8 Man', '8 Man', '2 Man',
    ]) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }));
    }
    fireEvent.change(screen.getByRole('combobox', { name: 'Winning method' }), { target: { value: 'tsumo' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Riichi' }), { target: { value: riichi } });

    fireEvent.click(screen.getByRole('button', { name: /Confirm Hand/ }));

    const score = within(screen.getByRole('region', { name: 'Legal winning hand' }));
    expect(score.getByText(String(han))).toBeInTheDocument();
    expect(score.getByText('Sanbaiman')).toBeInTheDocument();
    expect(score.getByText(`${(24000).toLocaleString()} points`)).toBeInTheDocument();
    expect(score.getByText('Chinitsu').closest('li')).toHaveTextContent(/Full Flush\s+Chinitsu/);
    if (riichi === 'riichi') {
      expect(score.getByText('Riichi').closest('li')).toHaveTextContent(/^Riichi\s+1 han$/);
    }
    if (capped) expect(score.getByText('capped at sanbaiman')).toBeInTheDocument();
    else expect(score.queryByText('capped at sanbaiman')).toBeNull();
  });
});
