import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiTransport} from './adapter.mjs';
test('uses an explicitly supplied process key without DPAPI access', async () => {
    const previous=process.env.OPENAI_API_KEY;
    const fake=['sk','test_fixture'].join('-');
    try {
        process.env.OPENAI_API_KEY=fake;
        let requests=0;
        const transport=apiTransport(async (url, opts) => {
            requests++;
            assert.equal(url,'https://api.openai.com/v1/models');
            assert.equal(opts.headers.Authorization,'Bearer '+fake);
            return new Response(JSON.stringify({data:[]}),{status:200});
        });
        await transport('/models');
        assert.equal(requests,1);
    } finally {
        if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;
    }
});
