'use strict';
const path = require('path');
const { createApp } = require('./app');
const llm = require('./llm');

const PORT = Number(process.env.PORT || 3000);
const dataFile = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'db.json');
const app = createApp({ dataFile });
app.listen(PORT, '0.0.0.0', () => {
  const p = llm.provider();
  console.log(`GymSaathi listening on http://localhost:${PORT}`);
  console.log(p ? `LLM assist: ${p.name} (${p.model})` : 'LLM assist: off (AI key not set) - using built-in Hinglish parser');
});
