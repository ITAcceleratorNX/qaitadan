// Сервер вместо Telegram для тестов мониторинга: печатает каждое сообщение одной строкой
// и отвечает, как Bot API. Запуск — в сети стека: node fake-telegram.cjs (порт 8080).
require('node:http')
  .createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const form = (req.headers['content-type'] || '').includes('json')
        ? JSON.parse(body || '{}')
        : Object.fromEntries(new URLSearchParams(body));
      console.log(JSON.stringify({ path: req.url, ...form }));
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          result: {
            message_id: 1,
            date: 0,
            chat: { id: -1001, type: 'group' },
            text: '',
          },
        }),
      );
    });
  })
  .listen(8080);
