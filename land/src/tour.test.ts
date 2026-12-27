import { expect, test } from 'vitest'
import sample from '../fixtures/graziani-victory.json'
import { tour } from './tour'

const last = (n: number) => sample.orders[n - 1] as { player: string; order: Record<string, any> }

test('each chapter of the walkthrough ends on the order it describes', () => {
  const end = (title: string) => last(tour.find((t) => t[1] === title)![0])
  expect(end('Sollum occupied').order.move.path.at(-1)).toBe('C4021')
  expect(end('Artillery at Halfaya').order.barrage).toBeTruthy()
  expect(end('Close assault').order.assault.target).toBe('C3922')
  expect(end('Prisoner escort').order['march-prisoners'].path.at(-1)).toBe('C4120')
  expect(end('Withdrawal east').order.react.path[0]).toBe('C4131')
  expect(end('An independent battalion').order.detach.piece).toBe('unit:it:vi-libyan-bn')
  expect(end('Sidi Barrani taken').order.move.path.at(-1)).toBe('C4131')
  expect(tour.at(-1)![0]).toBe(sample.orders.length)
})
