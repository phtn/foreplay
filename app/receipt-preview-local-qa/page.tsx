'use client'
import { ReceiptDrawer } from '../admin/[eventId]/receipt-drawer'
export default function Fixture() {
  if (process.env.NODE_ENV !== 'development') return null
  return (
    <>
      {['pdf-opaque-id', 'sample.pdf', 'photo.png', 'broken.pdf'].map((file) => (
        <div key={file} data-file={file}>
          <ReceiptDrawer reference='Synthetic test' teamName='QA fixture'
            receiptUrl={`http://127.0.0.1:4392/${file}`}
            paymentConfirmed={false} onConfirmPayment={async () => {}} />
        </div>
      ))}
    </>
  )
}
