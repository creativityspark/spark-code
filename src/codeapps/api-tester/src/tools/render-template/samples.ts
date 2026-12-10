import type { RenderMode } from './renderTypes.ts'

export interface RenderSample {
  label: string
  template: string
  context: string
  table?: string
  recordId?: string
}

/** Example GUIDs are placeholders; replace them with records from your environment. */
export const exampleRecordIds = {
  account: '00000000-0000-0000-0000-000000000001',
  contact: '00000000-0000-0000-0000-000000000002',
}

export const renderSamples: Record<RenderMode, RenderSample[]> = {
  simple: [
    { label: 'Hello with object context', template: 'Hello {{ name }}', context: '{\n  "name": "Cris"\n}' },
    {
      label: 'Loop and filters',
      template: '{% for item in items %}- {{ item | upcase }}\n{% endfor %}Total: {{ items | size }}',
      context: '{\n  "items": ["alpha", "beta", "gamma"]\n}',
    },
    {
      label: 'HTML and JSON output',
      template: '<h1>Hello {{ name }}</h1>\n<img src="x" onerror="alert(\'unsafe\')">\n<pre>{"name":"{{ name }}"}</pre>',
      context: '{\n  "name": "Cris"\n}',
    },
    {
      label: 'JSON result',
      template: '{"greeting":"Hello {{ name }}","count":{{ count }}}',
      context: '{\n  "name": "Cris",\n  "count": 3\n}',
    },
  ],
  record: [
    {
      label: 'Example account with context override',
      template: 'Account: {{ name }}\nAccount number: {{ accountnumber }}',
      table: 'account',
      recordId: exampleRecordIds.account,
      context: '{\n  "name": "Override"\n}',
    },
    {
      label: 'Example FetchXML account names',
      template: '{% fetchxml accounts %}\n<fetch top="5"><entity name="account"><attribute name="name" /></entity></fetch>\n{% endfetchxml %}\n{% for account in accounts.results.entities %}{{ account.name }}\n{% endfor %}',
      table: 'account',
      recordId: exampleRecordIds.account,
      context: '',
    },
    {
      label: 'Example organization details',
      template: 'Organization: {% _orgDetails FriendlyName %}\nURL: {% _orgUrl %}\nRecord: {{ fullname }}',
      table: 'contact',
      recordId: exampleRecordIds.contact,
      context: '',
    },
  ],
  web: [
    {
      label: 'Welcome page with front matter',
      template: '---\ntitle: Welcome {{ name }}\nbody: Hello {{ name }}\n---\n<h1>Welcome {{ name }}</h1>',
      table: 'account',
      recordId: exampleRecordIds.account,
      context: '{\n  "name": "Cris"\n}',
    },
    {
      label: 'Contact header',
      template: '---\ntitle: Header\n---\n<header>{{ fullname }}</header>',
      table: 'contact',
      recordId: exampleRecordIds.contact,
      context: '',
    },
  ],
}
