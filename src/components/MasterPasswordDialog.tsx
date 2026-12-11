import React, { useEffect, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { EncryptionService } from '../utils/encryption';

interface MasterPasswordDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (password: string) => void;
}

type DialogStage = 'password' | 'recovery-setup' | 'recovery-reset';

const RECOVERY_QUESTIONS = [
  'What is a private phrase you will remember?',
  'What nickname did you choose for your first game account?',
  'What is a word from a book that only you know?',
];

export const MasterPasswordDialog: React.FC<MasterPasswordDialogProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryAnswer, setRecoveryAnswer] = useState('');
  const [resetAnswer, setResetAnswer] = useState('');
  const [recoveryQuestion, setRecoveryQuestion] = useState(RECOVERY_QUESTIONS[0]);
  const [savedRecoveryQuestion, setSavedRecoveryQuestion] = useState('');
  const [pendingPassword, setPendingPassword] = useState('');
  const [stage, setStage] = useState<DialogStage>('password');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [isNewPassword, setIsNewPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    const checkStoredCredentials = async () => {
      setIsChecking(true);
      setError('');
      setStage('password');
      try {
        let isNew = false;
        let savedQuestion = '';

        if (window.electronAPI) {
          const masterResult = await window.electronAPI.loadMasterKey();
          if (!masterResult.success) {
            throw new Error(masterResult.error || 'Could not check the saved master password.');
          }
          isNew = !masterResult.data;

          const recoveryResult = await window.electronAPI.loadRecoveryQuestion();
          if (!recoveryResult.success) {
            throw new Error(recoveryResult.error || 'Could not check recovery settings.');
          }
          savedQuestion = recoveryResult.question || '';
        } else {
          isNew = !localStorage.getItem('masterPasswordHash');
          const savedRecovery = localStorage.getItem('masterPasswordRecovery');
          if (savedRecovery) {
            savedQuestion = JSON.parse(savedRecovery).question || '';
          }
        }

        if (active) {
          setIsNewPassword(isNew);
          setSavedRecoveryQuestion(savedQuestion);
          if (savedQuestion) setRecoveryQuestion(savedQuestion);
        }
      } catch (checkError) {
        if (active) {
          setError(checkError instanceof Error ? checkError.message : 'Could not check saved credentials.');
        }
      } finally {
        if (active) setIsChecking(false);
      }
    };

    checkStoredCredentials();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const saveRecoveryQuestion = async (question: string, answer: string) => {
    if (window.electronAPI) {
      const result = await window.electronAPI.saveRecoveryQuestion(question, answer);
      if (!result.success) {
        throw new Error(result.error || 'Could not save your recovery question.');
      }
      return;
    }

    const salt = EncryptionService.generateSalt();
    localStorage.setItem('masterPasswordRecovery', JSON.stringify({
      question,
      salt,
      answerHash: EncryptionService.hashRecoveryAnswer(answer, salt),
    }));
  };

  const authenticate = (authenticatedPassword: string) => {
    onAuthenticated(authenticatedPassword);
    setPassword('');
    setConfirmPassword('');
    setRecoveryAnswer('');
    setResetAnswer('');
    setPendingPassword('');
    setError('');
  };

  const validateNewPassword = () => {
    if (password.length < 8) {
      throw new Error('Use at least 8 characters for your master password.');
    }
    if (password !== confirmPassword) {
      throw new Error('The passwords do not match.');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      if (stage === 'password') {
        if (isNewPassword) {
          validateNewPassword();
          if (!recoveryAnswer.trim()) throw new Error('Add a recovery answer to continue.');

          const newHash = EncryptionService.hashPassword(password);
          if (window.electronAPI) {
            const result = await window.electronAPI.saveMasterKey(newHash);
            if (!result.success) throw new Error(result.error || 'Could not save your master password.');
          } else {
            localStorage.setItem('masterPasswordHash', newHash);
          }
          await saveRecoveryQuestion(recoveryQuestion, recoveryAnswer);
          setSavedRecoveryQuestion(recoveryQuestion);
          authenticate(password);
          return;
        }

        let savedHash = '';
        if (window.electronAPI) {
          const result = await window.electronAPI.loadMasterKey();
          if (!result.success || !result.data) {
            throw new Error(result.error || 'No master password is set up on this device.');
          }
          savedHash = result.data;
        } else {
          savedHash = localStorage.getItem('masterPasswordHash') || '';
        }

        if (!savedHash || !EncryptionService.verifyPassword(password, savedHash)) {
          throw new Error('That master password is not correct.');
        }

        if (EncryptionService.isLegacyPasswordHash(savedHash)) {
          const upgradedHash = EncryptionService.hashPassword(password);
          if (window.electronAPI) {
            const result = await window.electronAPI.saveMasterKey(upgradedHash);
            if (!result.success) throw new Error(result.error || 'Could not update password protection.');
          } else {
            localStorage.setItem('masterPasswordHash', upgradedHash);
          }
        }

        if (!savedRecoveryQuestion) {
          setPendingPassword(password);
          setStage('recovery-setup');
          return;
        }

        authenticate(password);
        return;
      }

      if (stage === 'recovery-setup') {
        if (!recoveryAnswer.trim()) throw new Error('Add a recovery answer to continue.');
        await saveRecoveryQuestion(recoveryQuestion, recoveryAnswer);
        setSavedRecoveryQuestion(recoveryQuestion);
        authenticate(pendingPassword);
        return;
      }

      validateNewPassword();
      if (!resetAnswer.trim()) throw new Error('Enter your saved recovery answer.');
      if (!recoveryAnswer.trim()) throw new Error('Add a new recovery answer to continue.');

      const newHash = EncryptionService.hashPassword(password);
      if (window.electronAPI) {
        const result = await window.electronAPI.recoverMasterPassword(
          resetAnswer,
          newHash,
          recoveryQuestion,
          recoveryAnswer
        );
        if (!result.success) throw new Error(result.error || 'Password recovery failed.');
      } else {
        const savedRecovery = localStorage.getItem('masterPasswordRecovery');
        if (!savedRecovery) throw new Error('No recovery question is set up in this browser.');
        const recovery = JSON.parse(savedRecovery) as { question: string; salt: string; answerHash: string };
        const answerHash = EncryptionService.hashRecoveryAnswer(resetAnswer, recovery.salt);
        if (answerHash !== recovery.answerHash) throw new Error('That recovery answer is not correct.');

        localStorage.removeItem('masterPasswordHash');
        localStorage.removeItem('masterPasswordRecovery');
        localStorage.setItem('masterPasswordHash', newHash);
        await saveRecoveryQuestion(recoveryQuestion, recoveryAnswer);
      }

      authenticate(password);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = () => {
    setPassword('');
    setConfirmPassword('');
    setResetAnswer('');
    setRecoveryAnswer('');
    setError('');
    setStage('recovery-reset');
  };

  const handleBackToPassword = () => {
    setStage('password');
    setPassword('');
    setConfirmPassword('');
    setResetAnswer('');
    setRecoveryAnswer('');
    setError('');
  };

  if (!isOpen) return null;

  const isRecoverySetup = stage === 'recovery-setup';
  const isRecoveryReset = stage === 'recovery-reset';
  const isPasswordStage = stage === 'password';

  return (
    <Overlay>
      <DialogContainer role="dialog" aria-modal="true" aria-labelledby="password-dialog-title">
        <BrandMark aria-hidden="true"><ShieldIcon viewBox="0 0 32 32"><path d="M16 3 27 7v8c0 7.3-4.8 12.4-11 15-6.2-2.6-11-7.7-11-15V7l11-4Zm0 4.1-7 2.5v5.4c0 5.1 3.1 9 7 11 3.9-2 7-5.9 7-11V9.6l-7-2.5Zm-1.2 12.5-3.1-3.1 1.8-1.8 1.3 1.3 3.8-3.8 1.8 1.8-5.6 5.6Z" /></ShieldIcon></BrandMark>

        <Eyebrow>{isRecoveryReset ? 'ACCOUNT RECOVERY' : 'PRIVATE BY DESIGN'}</Eyebrow>
        <DialogTitle id="password-dialog-title">
          {isRecoveryReset
            ? 'Reset master password'
            : isRecoverySetup
              ? 'Add a recovery question'
              : isNewPassword
                ? 'Create your password'
                : 'Welcome back'}
        </DialogTitle>
        <DialogDescription>
          {isRecoveryReset
            ? 'Verify your recovery answer and choose new credentials for this device.'
            : isRecoverySetup
              ? 'Set a private recovery answer so you can reset access later.'
              : isNewPassword
                ? 'Your account details are encrypted on this device with your master password.'
                : 'Enter your master password to unlock your encrypted account vault.'}
        </DialogDescription>

        {isChecking ? (
          <CheckingState><LoadingSpinner /> Checking device security…</CheckingState>
        ) : (
          <>
            {isRecoveryReset && (
              <>
                <QuestionCard>
                  <QuestionLabel>YOUR RECOVERY QUESTION</QuestionLabel>
                  <QuestionText>{savedRecoveryQuestion}</QuestionText>
                </QuestionCard>
                <PrivacyWarning role="note">
                  <strong>Important:</strong> A recovery answer cannot decrypt your old vault. Resetting removes the saved accounts, rank history, settings, and API key from this device. Existing encrypted data will not be recoverable.
                </PrivacyWarning>
              </>
            )}

            {isNewPassword && isPasswordStage && (
              <PrivacyNote>
                <span aria-hidden="true">🔒</span>
                <span>Your master password is not recoverable. Keep it private and choose a unique password.</span>
              </PrivacyNote>
            )}

            {isRecoverySetup && (
              <PrivacyNote>
                <span aria-hidden="true">🛡</span>
                <span>Use an answer that is difficult to guess. A made-up private phrase is safer than a public personal fact.</span>
              </PrivacyNote>
            )}

            {error && <ErrorMessage role="alert">{error}</ErrorMessage>}

            <form onSubmit={handleSubmit}>
              {isPasswordStage && (
                <>
                  <FieldLabel htmlFor="master-password">{isNewPassword ? 'Create master password' : 'Master password'}</FieldLabel>
                  <PasswordField>
                    <Input
                      id="master-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={isNewPassword ? 'At least 8 characters' : 'Enter your password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete={isNewPassword ? 'new-password' : 'current-password'}
                      minLength={isNewPassword ? 8 : undefined}
                      required
                      autoFocus
                      disabled={isLoading}
                    />
                    <VisibilityButton
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? 'Hide master password' : 'Show master password'}
                      disabled={isLoading}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </VisibilityButton>
                  </PasswordField>

                  {isNewPassword && (
                    <>
                      <FieldLabel htmlFor="confirm-master-password">Confirm master password</FieldLabel>
                      <PasswordField>
                        <Input
                          id="confirm-master-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          placeholder="Enter it again"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          autoComplete="new-password"
                          minLength={8}
                          required
                          disabled={isLoading}
                        />
                        <VisibilityButton
                          type="button"
                          onClick={() => setShowConfirmPassword((visible) => !visible)}
                          aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
                          disabled={isLoading}
                        >
                          {showConfirmPassword ? 'Hide' : 'Show'}
                        </VisibilityButton>
                      </PasswordField>
                      <RecoveryFields
                        question={recoveryQuestion}
                        setQuestion={setRecoveryQuestion}
                        answer={recoveryAnswer}
                        setAnswer={setRecoveryAnswer}
                        disabled={isLoading}
                      />
                    </>
                  )}
                </>
              )}

              {isRecoverySetup && (
                <RecoveryFields
                  question={recoveryQuestion}
                  setQuestion={setRecoveryQuestion}
                  answer={recoveryAnswer}
                  setAnswer={setRecoveryAnswer}
                  disabled={isLoading}
                />
              )}

              {isRecoveryReset && (
                <>
                  <FieldLabel htmlFor="saved-recovery-answer">Recovery answer</FieldLabel>
                  <Input
                      id="saved-recovery-answer"
                    type="password"
                    placeholder="Enter your saved recovery answer"
                    value={resetAnswer}
                    onChange={(event) => setResetAnswer(event.target.value)}
                    autoComplete="off"
                    required
                    disabled={isLoading}
                  />
                  <FieldLabel htmlFor="new-master-password">New master password</FieldLabel>
                  <PasswordField>
                    <Input
                      id="new-master-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="At least 8 characters"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      disabled={isLoading}
                    />
                    <VisibilityButton
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? 'Hide new master password' : 'Show new master password'}
                      disabled={isLoading}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </VisibilityButton>
                  </PasswordField>
                  <FieldLabel htmlFor="confirm-new-master-password">Confirm new password</FieldLabel>
                  <PasswordField>
                    <Input
                      id="confirm-new-master-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Enter it again"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      disabled={isLoading}
                    />
                    <VisibilityButton
                      type="button"
                      onClick={() => setShowConfirmPassword((visible) => !visible)}
                      aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
                      disabled={isLoading}
                    >
                      {showConfirmPassword ? 'Hide' : 'Show'}
                    </VisibilityButton>
                  </PasswordField>
                  <RecoveryFields
                    question={recoveryQuestion}
                    setQuestion={setRecoveryQuestion}
                    answer={recoveryAnswer}
                    setAnswer={setRecoveryAnswer}
                    disabled={isLoading}
                    label="New recovery question"
                  />
                </>
              )}

              <ButtonContainer>
                {isRecoveryReset ? (
                  <TextButton type="button" onClick={handleBackToPassword} disabled={isLoading}>Back to sign in</TextButton>
                ) : isPasswordStage && !isNewPassword ? (
                  savedRecoveryQuestion ? (
                    <TextButton type="button" onClick={handleForgotPassword} disabled={isLoading}>Forgot password?</TextButton>
                  ) : (
                    <MutedHint>No recovery question set</MutedHint>
                  )
                ) : isRecoverySetup && pendingPassword ? (
                  <TextButton type="button" onClick={() => authenticate(pendingPassword)} disabled={isLoading}>Skip for now</TextButton>
                ) : (
                  <SecondaryButton type="button" onClick={onClose} disabled={isLoading}>Cancel</SecondaryButton>
                )}
                <PrimaryButton type="submit" disabled={isLoading || isChecking}>
                  {isLoading && <LoadingSpinner />}
                  {isRecoveryReset
                    ? 'Reset & clear vault'
                    : isRecoverySetup
                      ? 'Save recovery'
                      : isNewPassword
                        ? 'Create secure vault'
                        : 'Unlock vault'}
                </PrimaryButton>
              </ButtonContainer>
            </form>

            <SecurityFooter>
              <SecurityDot aria-hidden="true" />
              <span>Encrypted locally on this device</span>
            </SecurityFooter>
          </>
        )}
      </DialogContainer>
    </Overlay>
  );
};

interface RecoveryFieldsProps {
  question: string;
  setQuestion: (question: string) => void;
  answer: string;
  setAnswer: (answer: string) => void;
  disabled: boolean;
  label?: string;
}

const RecoveryFields: React.FC<RecoveryFieldsProps> = ({
  question,
  setQuestion,
  answer,
  setAnswer,
  disabled,
  label = 'Recovery question',
}) => (
  <RecoverySection>
    <FieldLabel htmlFor="recovery-question">{label}</FieldLabel>
    <Select
      id="recovery-question"
      value={question}
      onChange={(event) => setQuestion(event.target.value)}
      disabled={disabled}
    >
      {RECOVERY_QUESTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
    </Select>
    <FieldLabel htmlFor="recovery-answer">Private recovery answer</FieldLabel>
    <Input
      id="recovery-answer"
      type="password"
      placeholder="Choose an answer only you know"
      value={answer}
      onChange={(event) => setAnswer(event.target.value)}
      autoComplete="off"
      required
      disabled={disabled}
    />
    <FieldHint>Answers are case-insensitive. Avoid real personal details that others could guess.</FieldHint>
  </RecoverySection>
);

const entrance = keyframes`
  from { opacity: 0; transform: translateY(12px) scale(0.99); }
  to { opacity: 1; transform: translateY(0) scale(1); }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
  padding: 24px;
  background:
    radial-gradient(ellipse at 50% 0%, ${props => props.theme.colors.primary}24, transparent 48%),
    rgba(8, 11, 15, 0.88);
  backdrop-filter: blur(12px);
`;

const DialogContainer = styled.div`
  width: min(100%, 470px);
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 34px;
  border: 1px solid ${props => props.theme.colors.border};
  border-radius: 20px;
  background: linear-gradient(160deg, ${props => props.theme.colors.surface}, ${props => props.theme.colors.background} 70%);
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.025) inset;
  animation: ${entrance} 220ms ease-out;

  @media (max-width: 520px) {
    padding: 24px 20px;
  }
`;

const BrandMark = styled.div`
  width: 58px;
  height: 58px;
  display: grid;
  place-items: center;
  margin: 0 auto 15px;
  border-radius: 18px;
  background: linear-gradient(145deg, ${props => props.theme.colors.primary}, #b6283a);
  box-shadow: 0 10px 24px ${props => props.theme.colors.primary}40;
`;

const ShieldIcon = styled.svg`
  width: 32px;
  height: 32px;
  fill: #fff;
`;

const Eyebrow = styled.div`
  color: ${props => props.theme.colors.primary};
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2px;
  text-align: center;
`;

const DialogTitle = styled.h2`
  margin: 7px 0 0;
  color: ${props => props.theme.colors.text.primary};
  font-size: 25px;
  font-weight: 750;
  letter-spacing: -0.5px;
  text-align: center;
`;

const DialogDescription = styled.p`
  margin: 8px 0 22px;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 13px;
  line-height: 1.55;
  text-align: center;
`;

const FieldLabel = styled.label`
  display: block;
  margin: 14px 0 7px;
  color: ${props => props.theme.colors.text.primary};
  font-size: 12px;
  font-weight: 650;
`;

const Input = styled.input`
  width: 100%;
  min-width: 0;
  padding: 12px 13px;
  border: 1px solid ${props => props.theme.colors.border};
  border-radius: 10px;
  background: ${props => props.theme.colors.background};
  color: ${props => props.theme.colors.text.primary};
  font-family: ${props => props.theme.fonts.primary};
  font-size: 14px;
  transition: border-color 150ms ease, box-shadow 150ms ease;
  box-sizing: border-box;

  &:focus {
    outline: none;
    border-color: ${props => props.theme.colors.primary};
    box-shadow: 0 0 0 3px ${props => props.theme.colors.primary}20;
  }

  &::placeholder {
    color: ${props => props.theme.colors.text.secondary}90;
  }
`;

const PasswordField = styled.div`
  position: relative;
  display: flex;
  align-items: center;

  ${Input} {
    padding-right: 68px;
  }
`;

const VisibilityButton = styled.button`
  position: absolute;
  right: 8px;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${props => props.theme.colors.primary}15;
    color: ${props => props.theme.colors.primary};
  }
  &:disabled { cursor: not-allowed; }
`;

const Select = styled.select`
  width: 100%;
  padding: 12px 13px;
  border: 1px solid ${props => props.theme.colors.border};
  border-radius: 10px;
  background: ${props => props.theme.colors.background};
  color: ${props => props.theme.colors.text.primary};
  font: inherit;
  font-size: 13px;
  &:focus {
    outline: none;
    border-color: ${props => props.theme.colors.primary};
    box-shadow: 0 0 0 3px ${props => props.theme.colors.primary}20;
  }
  option { background: ${props => props.theme.colors.background}; }
`;

const RecoverySection = styled.div` margin-top: 5px; `;
const FieldHint = styled.div`
  margin-top: 7px;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 11px;
  line-height: 1.4;
`;

const PrivacyNote = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0 0 15px;
  padding: 11px 12px;
  border: 1px solid ${props => props.theme.colors.primary}30;
  border-radius: 10px;
  background: ${props => props.theme.colors.primary}0d;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 11px;
  line-height: 1.5;
`;

const PrivacyWarning = styled.div`
  margin: 14px 0;
  padding: 12px;
  border: 1px solid ${props => props.theme.colors.warning}70;
  border-radius: 10px;
  background: ${props => props.theme.colors.warning}12;
  color: ${props => props.theme.colors.text.primary};
  font-size: 11px;
  line-height: 1.5;
  strong { color: ${props => props.theme.colors.warning}; }
`;

const QuestionCard = styled.div`
  padding: 12px 14px;
  border: 1px solid ${props => props.theme.colors.border};
  border-radius: 10px;
  background: ${props => props.theme.colors.background};
`;

const QuestionLabel = styled.div`
  color: ${props => props.theme.colors.text.secondary};
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 1px;
`;

const QuestionText = styled.div`
  margin-top: 5px;
  color: ${props => props.theme.colors.text.primary};
  font-size: 13px;
  font-weight: 600;
`;

const ButtonContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 20px;
`;

const PrimaryButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  padding: 10px 16px;
  border: 1px solid ${props => props.theme.colors.primary};
  border-radius: 10px;
  background: linear-gradient(135deg, ${props => props.theme.colors.primary}, #d83244);
  color: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 750;
  cursor: pointer;
  box-shadow: 0 5px 16px ${props => props.theme.colors.primary}25;
  transition: transform 150ms ease, box-shadow 150ms ease, opacity 150ms ease;

  &:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 8px 20px ${props => props.theme.colors.primary}35; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;

const SecondaryButton = styled(PrimaryButton)`
  border-color: ${props => props.theme.colors.border};
  background: ${props => props.theme.colors.surface};
  color: ${props => props.theme.colors.text.secondary};
  box-shadow: none;
  &:hover:not(:disabled) { color: ${props => props.theme.colors.text.primary}; box-shadow: none; }
`;

const TextButton = styled.button`
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: ${props => props.theme.colors.primary};
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
  &:hover:not(:disabled) { text-decoration: underline; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const MutedHint = styled.span`
  max-width: 145px;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 10px;
  line-height: 1.35;
`;

const SecurityFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: 22px;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 10px;
  opacity: 0.8;
`;

const SecurityDot = styled.span`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: ${props => props.theme.colors.success};
  box-shadow: 0 0 8px ${props => props.theme.colors.success}80;
`;

const CheckingState = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 130px;
  color: ${props => props.theme.colors.text.secondary};
  font-size: 13px;
`;

const ErrorMessage = styled.div`
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 1px solid ${props => props.theme.colors.error}70;
  border-radius: 9px;
  background: ${props => props.theme.colors.error}12;
  color: ${props => props.theme.colors.error};
  font-size: 12px;
  line-height: 1.4;
`;

const spin = keyframes`to { transform: rotate(360deg); }`;
const LoadingSpinner = styled.span`
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: ${spin} 650ms linear infinite;
`;
