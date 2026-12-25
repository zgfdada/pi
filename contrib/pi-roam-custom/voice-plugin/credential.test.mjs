import test from 'node:test';
import assert from 'node:assert/strict';
import {localKey} from './voice-service.mjs';
test('uses owner-supplied process key instead of DPAPI',()=>{
    const previous=process.env.OPENAI_API_KEY;
    const fake=['sk','test_fixture'].join('-');
    try {process.env.OPENAI_API_KEY=fake;assert.equal(localKey(),fake);}
    finally {if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;}
});
