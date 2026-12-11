// 1) Cole aqui a configuração do seu projeto Firebase
//    (Console do Firebase > Configurações do projeto > Seus apps > App da Web > Configuração do SDK).
//    Esses dados não são segredo: quem protege o caixa são as regras do arquivo firestore.rules.
//    Enquanto estiver "COLE_AQUI", o app abre em MODO DEMONSTRAÇÃO (dados só neste aparelho).
export const firebaseConfig = {
  apiKey: "AIzaSyCBYCHrmFTJ13zgC9Ssu02RzYtqF5Hf70U",
  authDomain: "caixa-restaurante-d257e.firebaseapp.com",
  projectId: "caixa-restaurante-d257e",
  storageBucket: "caixa-restaurante-d257e.firebasestorage.app",
  messagingSenderId: "883939890486",
  appId: "1:883939890486:web:bb784567658ce9f60e8f97"
};

// 2) E-mails com acesso total (dono e administrador), em minúsculas.
//    Tem que ser a MESMA lista do firestore.rules. Eles veem tudo, fazem backup e liberam os funcionários (aba Ajustes).
export const emailsDonos = [
  "jvborba04@gmail.com",
  "emerson.almeidar@gmail.com",
  // "outro-email@gmail.com",   <- para dar acesso total a mais alguém: tire as duas barras e troque o e-mail
];
