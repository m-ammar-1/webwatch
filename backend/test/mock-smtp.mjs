import net from 'node:net';

/**
 * Lightweight local RFC 5321 mock SMTP server for automated Nodemailer integration tests.
 * Captures real SMTP envelopes and HTML/text payloads in memory without sending external mail.
 */
export function startMockSmtpServer() {
  const messages = [];
  let failMode = false;

  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let authLoginStep = 0;
    let current = { mailFrom: '', rcptTo: [], rawData: '' };

    socket.write('220 webwatch-mock-smtp.local ESMTP\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');

      while (true) {
        if (inData) {
          const endIdx = buffer.indexOf('\r\n.\r\n');
          if (endIdx === -1) break;
          current.rawData = buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;

          if (failMode) {
            socket.write('550 Simulated SMTP rejection\r\n');
          } else {
            const otpMatch = current.rawData.match(/verification code is:\s*(\d{6})/i);
            messages.push({
              ...current,
              otp: otpMatch ? otpMatch[1] : null,
              receivedAt: new Date(),
            });
            socket.write('250 2.0.0 Message accepted\r\n');
          }
          current = { mailFrom: '', rcptTo: [], rawData: '' };
          continue;
        }

        const lineEnd = buffer.indexOf('\r\n');
        if (lineEnd === -1) break;
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const upper = line.toUpperCase();

        if (authLoginStep === 1) {
          authLoginStep = 2;
          socket.write('334 UGFzc3dvcmQ6\r\n');
        } else if (authLoginStep === 2) {
          authLoginStep = 0;
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-webwatch-mock-smtp.local\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (upper.startsWith('AUTH LOGIN')) {
          authLoginStep = 1;
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current.mailFrom = line.slice(10).trim();
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          if (failMode) {
            socket.write('550 5.1.1 Simulated SMTP delivery failure\r\n');
          } else {
            current.rcptTo.push(line.slice(8).trim());
            socket.write('250 2.1.5 OK\r\n');
          }
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'RSET') {
          current = { mailFrom: '', rcptTo: [], rawData: '' };
          socket.write('250 OK\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        port: address.port,
        messages,
        setFailMode(enabled) {
          failMode = Boolean(enabled);
        },
        getLastMessageFor(email) {
          const lower = email.toLowerCase();
          for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].rcptTo.some((r) => r.toLowerCase().includes(lower))) {
              return messages[i];
            }
          }
          return null;
        },
        close() {
          return new Promise((res) => server.close(() => res()));
        },
      });
    });
  });
}
