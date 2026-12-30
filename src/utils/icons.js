export const MENU_ICON_PRESETS = Object.freeze([
  '🍜',
  '🍲',
  '🥣',
  '🍗',
  '🥟',
  '🧆',
  '🌶️',
  '🧋',
  '🍊',
  '🧊',
  '🥤',
  '🍵',
]);

export const TEMPLATE_ICON_PRESETS = Object.freeze([
  '🍜',
  '🥩',
  '🍗',
  '🥬',
  '🌶️',
  '🔥',
  '🧊',
  '🛍️',
  '🧅',
  '🧄',
  '🧂',
  '⚡',
  '💧',
  '🧴',
]);

/**
 * Mengembalikan ikon bawaan yang cocok untuk sebuah menu apabila belum dipilih manual.
 */
export function getMenuIcon(menu) {
  if (menu?.icon) return menu.icon;
  const name = String(menu?.name || '').toLowerCase();
  if (name.includes('jeruk')) return '🍊';
  if (name.includes('teh')) return '🧋';
  if (name.includes('es ') || menu?.category === 'minuman') return '🥤';
  if (name.includes('bakso') && !name.includes('mie')) return '🍲';
  if (name.includes('mie')) return '🍜';
  return menu?.category === 'bakso' ? '🍲' : '🍜';
}

/**
 * Mengembalikan ikon bawaan yang cocok untuk template belanja pasar.
 */
export function getTemplateIcon(template) {
  if (template?.icon) return template.icon;
  const name = String(template?.name || '').toLowerCase();
  if (name.includes('mie')) return '🍜';
  if (name.includes('sapi')) return '🥩';
  if (name.includes('ayam')) return '🍗';
  if (name.includes('sawi') || name.includes('sayur')) return '🥬';
  if (name.includes('cabai') || name.includes('bumbu')) return '🌶️';
  if (name.includes('gas') || name.includes('lpg')) return '🔥';
  if (name.includes('es')) return '🧊';
  if (name.includes('plastik') || name.includes('karet')) return '🛍️';
  if (name.includes('listrik')) return '⚡';
  if (name.includes('air')) return '💧';
  return '🛒';
}
