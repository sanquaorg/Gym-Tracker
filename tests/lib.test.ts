import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../src/lib.ts'

test('weeks start on Saturday', () => {
  assert.equal(L.weekStart('2027-01-02'), '2027-01-02') // Saturday
  assert.equal(L.weekStart('2027-01-01'), '2026-12-26') // Friday, across the year
  assert.equal(L.weekStart('2027-01-03'), '2027-01-02')
})
test('plan matches the split', () => {
  assert.equal(L.plannedFor('2027-01-02'), 'Upper A')
  assert.equal(L.plannedFor('2027-01-03'), 'Lower A')
  assert.equal(L.plannedFor('2027-01-05'), 'Upper B')
  assert.equal(L.plannedFor('2027-01-07'), 'Rest')
})
test('pace parsing', () => {
  for (const s of ['5:30', '5.30', '530']) assert.equal(L.parsePace(s), 330)
  assert.equal(L.parsePace('6'), 360)
  assert.equal(L.parsePace('10:05'), 605)
  for (const s of ['', '5:75', 'abc', '0:30', '5:3', '75:00']) assert.equal(L.parsePace(s), null)
  assert.equal(L.fmtPace(605), '10:05')
})
test('numbers', () => {
  assert.equal(L.parseNum('42,5'), 42.5)
  for (const s of ['', '-1', '1e3', '4.']) assert.equal(L.parseNum(s), null)
})
test('average from splits weights the last part kilometre', () => {
  assert.equal(L.avgFromSplits([300, 360], 2), 330)
  assert.equal(L.avgFromSplits([300, 360], 1.5), 320)
  assert.equal(L.avgFromSplits([300], 2), null)
})
test('goal progress is clamped', () => {
  assert.equal(L.goalPct(100, 120, 110), 50)
  assert.equal(L.goalPct(100, 120, 90), 0)
  assert.equal(L.goalPct(100, 120, 130), 100)
})
test('plan text', () => {
  assert.equal(L.planText({ warmup: '10, 5', sets: 3, reps: '6-10' }), 'warm-up 2 sets (10, 5 reps), working 3 × 6-10')
  assert.equal(L.planText({ warmup: '8', sets: 0, reps: '' }), 'warm-up 1 set (8 reps)')
  assert.equal(L.planText({ warmup: ' ', sets: 2, reps: 'max' }), 'working 2 × max')
})
test('ticks cover the data', () => {
  for (const [a, b, z] of [[74.2, 75.1, false], [0, 12500, true], [70, 70, false], [0, 0, true]] as const) {
    const t = L.ticks(a, b, z)
    assert.ok(t[0] <= a && t.at(-1)! >= b && t.length >= 2 && t.length <= 6, JSON.stringify(t))
  }
})
