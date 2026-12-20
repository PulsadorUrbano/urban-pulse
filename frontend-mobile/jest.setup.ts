// Mocks globales de Jest: evitan cargar `global.css` (Tailwind) y la fuente del icono en los tests.
jest.mock('@/global.css', () => ({}));
jest.mock('@expo/vector-icons/MaterialIcons', () => 'MaterialIcons');
// Vibración: sin módulo nativo en Jest. Los tests que la comprueban leen estos mocks.
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));
