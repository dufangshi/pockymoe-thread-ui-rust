import { expect, it } from 'vitest';
import { KeyOrder } from './keyOrder';

it('counts deletes against pending graphemes, even across keys and fragmented inserts', () => {
  const order = new KeyOrder();
  order.down('先写');
  order.down('👩‍💻');
  order.down('Backspace');
  expect(order.backward()).toBe(true);
  expect(order.backward()).toBe(true);
  expect(order.insert('先')).toBe('先');
  expect(order.insert('写👩‍💻')).toBe('');
  expect(order.backward()).toBe(false);
  expect(order.insert('写👩‍💻')).toBe('写👩‍💻');
});

it('never retracts a key issued after the backspace or an unrelated replacement', () => {
  const order = new KeyOrder();
  order.down('删掉');
  order.down('Backspace');
  order.down('留');
  expect([order.backward(), order.backward(), order.backward()]).toEqual([true, true, false]);
  expect(order.insert('删掉留')).toBe('留');
  order.up('Backspace');
  order.down('，');
  expect(order.backward()).toBe(false);
  order.down('Backspace');
  expect(order.backward()).toBe(true);
  expect(order.insert('。')).toBe('。');
  expect(order.insert('，')).toBe('，');
});

it('retires one uncommitted key per release and abandons edits on a context change', () => {
  const order = new KeyOrder();
  order.down('字');
  order.down('字');
  order.up('字');
  order.down('Backspace');
  expect(order.backward()).toBe(true);
  expect(order.backward()).toBe(false);
  order.reset();
  expect(order.insert('字')).toBe('字');
  expect(order.insert('字')).toBe('字');
});
