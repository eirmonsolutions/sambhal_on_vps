import { SignIn } from '@sambhal/app-core';

export default function StaffSignIn() {
  return <SignIn logo={require('../../assets/logo.png')} heading="Sambhal staff" defaultCode="+91" intro="Sign in with your work mobile number." />;
}
