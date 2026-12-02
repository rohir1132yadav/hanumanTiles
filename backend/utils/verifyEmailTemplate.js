const verifyEmailTemplate = ({ name, url }) => {
  return `
  <p>Dear ${name}</p>
  <p>Thank you for registering with Hanuman Tiles.</p>
  <a href="${url}" style="color:white;background:blue;margin-top:10px;padding:8px 16px;display:inline-block;text-decoration:none;">
  Verify Email
  </a>
  `
}

export default verifyEmailTemplate
