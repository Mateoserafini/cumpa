import path from "path";
import dotenv from "dotenv";

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import emailService from "../src/modules/notifications/email.service";

async function run() {
  // Destinatario: argumento de línea de comandos o TEST_EMAIL_TO (nunca un email fijo en el código)
  const targetEmail = process.argv[2] || process.env.TEST_EMAIL_TO;
  if (!targetEmail) {
    console.error("Uso: npm run email:test -- destinatario@ejemplo.com  (o definí TEST_EMAIL_TO)");
    process.exit(1);
  }
  console.log(`\n🐾 [Test Email] Iniciando prueba de despacho a: ${targetEmail}`);
  console.log(`Configuración: HOST=${process.env.SMTP_HOST || "smtp.gmail.com"}, PORT=${process.env.SMTP_PORT || 465}\n`);

  try {
    const result = await emailService.sendVerificationEmail(
      targetEmail,
      "Prueba",
      "0".repeat(64)
    );

    if (result.success) {
      console.log(`\n🎉 Correo de prueba enviado exitosamente!`);
      console.log(`MessageId: ${result.id}`);
      console.log(`Revisa la bandeja de entrada o spam de: ${targetEmail}\n`);
    } else {
      console.error(`\n❌ Error en el envío:`, result.error);
    }
  } catch (error) {
    console.error(`\n❌ Excepción inesperada:`, error);
  }
}

run();

