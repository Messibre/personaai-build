declare module "pdf-parse/lib/pdf.js/v1.10.100/build/pdf.worker.js" {
  interface MessageHandler {
    on(message: string, handler: (data: { verbosity: number }) => void): void
  }
  const worker: { WorkerMessageHandler: { setup(handler: MessageHandler, port: object): void } }
  export default worker
}
