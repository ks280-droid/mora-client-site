import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { intake } from './intake.mjs';

test('private write-only intake', async t => {
  const db = new DatabaseSync(':memory:');
  const server = intake(db);
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.close(); db.close(); });
  const url = 'http://127.0.0.1:' + server.address().port + '/smt';
  const headers = {origin:'https://ks280-droid.github.io','content-type':'application/json'};
  const data = {version:1, requestType:'smt_assisted_retrieval', requestId:crypto.randomUUID(),
    fullName:'Test Only', company:'', email:'test@example.org', retailProvider:'Example',
    meters:[{esiId:'01234567890123456',meterNumber:'A-123'}], consent:true, consentText:'Request access', website:''};
  const post = async changes => (await fetch(url,{method:'POST',headers,body:JSON.stringify({...data,...changes})})).status;
  assert.equal((await fetch(url,{headers})).status,405);
  assert.equal((await fetch(url,{method:'OPTIONS',headers})).status,204);
  assert.equal((await fetch(url,{method:'POST'})).status,403);
  for (const invalid of [{consent:false},{meters:[]},{meters:data.meters.concat(data.meters)},{website:'spam'},{email:'bad'}])
    assert.equal(await post(invalid),400);
  assert.equal(await post({company:'X'.repeat(17000)}),413);
  assert.equal(await post({}),200);
  assert.equal(await post({}),200);
  assert.equal(await post({fullName:'Changed'}),409);
  const rows = db.prepare('SELECT * FROM requests').all();
  assert.equal(rows.length,1);
  assert.deepEqual(JSON.parse(rows[0].details).meters,data.meters);
});
