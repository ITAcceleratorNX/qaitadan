import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import {
  ProposalRenderer,
  type ClientProposalView,
} from '../application/proposal-export';

@Injectable()
export class ProposalPdf extends ProposalRenderer {
  async render(view: ClientProposalView) {
    const font = createRequire(__filename).resolve(
      'dejavu-fonts-ttf/ttf/DejaVuSans.ttf',
    );
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: view.title,
        CreationDate: new Date(view.createdAt),
        Author: view.authorName ?? undefined,
      },
    });
    const chunks: Buffer[] = [];
    const complete = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });
      doc.on('error', reject);
    });
    doc.font(font).fontSize(19).text(`${view.title} №${view.number}`);
    doc
      .moveDown()
      .fontSize(11)
      .text(`Клиент: ${view.clientName}`)
      .text(`Проект: ${view.dealTitle}`)
      .text(`Дата: ${view.createdAt.slice(0, 10)}`);
    if (view.authorName) doc.text(`Подготовил: ${view.authorName}`);
    if (view.directionName) doc.text(`Направление: ${view.directionName}`);
    if (view.validUntil) doc.text(`Действует до: ${view.validUntil}`);
    if (view.services.length) {
      doc.moveDown().fontSize(14).text('Состав работ');
      for (const [index, item] of view.services.entries())
        doc
          .moveDown(0.5)
          .fontSize(11)
          .text(
            `${index + 1}. ${item.name} — ${item.volume ?? item.quantity} ${item.unitName ?? ''}${item.billingType === 'MONTHLY' ? ' в месяц' : ', разово'}`,
          );
      doc
        .moveDown()
        .fontSize(15)
        .text(`Стоимость проекта: ${view.totalAmount} ${view.currency}`);
    }
    doc.end();
    return {
      fileName: `proposal-${view.number}.pdf`,
      mimeType: 'application/pdf',
      base64: (await complete).toString('base64'),
    };
  }
}
