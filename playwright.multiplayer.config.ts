import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync(edge)?edge:undefined);
export default defineConfig({
  testDir:'./tests/interactive',workers:1,fullyParallel:false,timeout:0,
  outputDir:`test-results-multiplayer/${process.pid}-${Date.now()}`,
  expect:{timeout:15000},reporter:'list',
  projects:[{name:'manual'},{name:'auto'}],
  use:{...devices['Pixel 7'],baseURL:'http://127.0.0.1:5173',
    headless:process.env.TABLE_HEADLESS==='1',launchOptions:{executablePath},
    screenshot:'only-on-failure',trace:'retain-on-failure'},
  webServer:{command:'npm run dev',url:'http://127.0.0.1:5173/api/health',reuseExistingServer:true,timeout:60000},
});
