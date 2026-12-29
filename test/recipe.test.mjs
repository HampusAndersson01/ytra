import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import * as ytra from '../dist/index.js';
const example = JSON.parse(await readFile(new URL('../examples/swedish-house.json', import.meta.url), 'utf8'));
test('loads the initial schema-versioned example', () => {
  assert.equal(ytra.isBuildingRecipe(example), true);
});
test('rejects invalid input and unsupported versions', () => {
  for (const value of [null, [], {}, {...example,schemaVersion:2}, {...example,type:'unknown'}, {...example,width:0}, {...example,depth:Infinity}, {...example,floors:1.5}, {...example,seed:-1}, {...example,roof:{type:'flat',pitchDegrees:30}}, {...example,roof:{type:'gable',pitchDegrees:90}}, {...example,roof:undefined}]) {
    assert.equal(ytra.isBuildingRecipe(value), false);
  }
});
