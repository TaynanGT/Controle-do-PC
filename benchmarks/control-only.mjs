import { open } from './run.mjs';

const bench = await open(process.argv[2]);
try {
  for (;;) {
    const status = await bench.next();
    if (status.event === 'end') {
      console.log(JSON.stringify(status));
      if (status.pending.length || Object.values(status.exits).some(code => code !== 0)) process.exitCode = 2;
      break;
    }
  }
} finally {
  await bench.stop();
}
