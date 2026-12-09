-- Dinamica de bonus (pedidos x clientes x valor) - ligada apenas para o cliente Safra.
-- A coluna FEATURE_BONUS_HABILITADA e criada sozinha na subida do backend (ensureCentralSchema);
-- este script so liga a flag. Confira o id/nome da organizacao antes de rodar.
SELECT id_organizacao, nome FROM organizacoes_auth WHERE nome LIKE '%SAFRA%';

UPDATE organizacoes_auth
   SET FEATURE_BONUS_HABILITADA = 1
 WHERE nome LIKE '%SAFRA%';

-- A tabela de adiantamentos (bonus_adiantamentos) e criada no banco do tenant no primeiro uso.
