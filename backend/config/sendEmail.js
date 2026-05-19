import { Resend } from 'resend';
import dotenv from 'dotenv'
dotenv.config()

const resend = process.env.RESEND_API ? new Resend(process.env.RESEND_API) : null;

const sendEmail =async({sendTo ,subject ,html})=>{
  try{
    if (!resend) {
      throw new Error("RESEND_API is not defined in the environment variables");
    }

    const { data, error } = await resend.emails.send({
    from: 'Hanuman Tiles <onboarding@resend.dev>',
    to: sendTo,
    subject: subject,
    html: html,
    });

    if (error) {
    return console.error({ error });
  } 

  return data
  }catch(error){
    console.log(error)
  }
}

export default sendEmail
