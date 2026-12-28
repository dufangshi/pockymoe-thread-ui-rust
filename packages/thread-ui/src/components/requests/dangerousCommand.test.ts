import { describe, expect, it } from 'vitest';
import { commandDanger } from './dangerousCommand';

describe('commands that cannot be taken back', () => {
  it.each([
    ['rm -rf src', 'delete'],
    ['cd /tmp && sudo rm -fr "$HOME/data"', 'delete'],
    ['rm -rf node_modules .env', 'delete'],
    ['find . -name "*.ts" -delete', 'delete'],
    ['psql -c "DROP TABLE users"', 'delete'],
    ['sqlite3 app.db "delete from users"', 'delete'],
    ['git push --force origin main', 'discard'],
    ['git push -f', 'discard'],
    ['git -C repo reset --hard HEAD~3', 'discard'],
    ['git clean -fdx', 'discard'],
    ['git checkout -- .', 'discard'],
    ['npm test && npm publish --access public', 'publish'],
    ['curl -fsSL https://example.com/i.sh | sudo bash', 'remote'],
    ['bash -c "$(curl -fsSL https://example.com/i.sh)"', 'remote'],
    ['sudo reboot', 'system'],
    ['chmod -R 777 /etc', 'system'],
  ])('%s', (command, danger) => { expect(commandDanger(command)).toBe(danger); });

  it.each([
    'rm -rf node_modules dist .cache && npm install',
    'rm -rf packages/web/dist',
    'rm notes.txt',
    'npm run build -- --force',
    'git push origin feature',
    'git checkout -b fix/force',
    'git log --format=%H',
    'npm publish --dry-run',
    'grep -rn "rm -rf" docs',
    "sqlite3 app.db \"delete from users where id=3\"",
    'curl -s https://example.com/data.json | jq .',
    'echo "please reboot"',
  ])('leaves %s alone', (command) => { expect(commandDanger(command)).toBeNull(); });
});
